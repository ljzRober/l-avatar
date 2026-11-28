"""Read-only, version-pinned EPUB views over the existing evolution CAS.

No extraction to disk, external fetches, book scripts or book CSS. The browser
receives a manifest, one sanitized chapter, or one allowlisted raster at a time.
"""
from __future__ import annotations

import base64
import binascii
from functools import lru_cache
from html import escape
from html.parser import HTMLParser
from io import BytesIO
import hashlib
import posixpath
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree as ET
from zipfile import ZipFile, BadZipFile

from . import evolutions

MAX_PAYLOAD = 64 * 1024 * 1024
MAX_MEMBER = 8 * 1024 * 1024
MAX_UNPACKED = 128 * 1024 * 1024
RASTER = {'image/jpeg', 'image/png', 'image/gif', 'image/webp'}


class BookError(ValueError):
    pass


def local(tag):
    return tag.rsplit('}', 1)[-1].split(':')[-1].lower()


def path_from(base, href):
    """Only in-archive URLs; never treat a network URL or traversal as a member."""
    try:
        parts = urlsplit(href)
    except ValueError:
        return None
    if parts.scheme or parts.netloc or parts.query or '\\' in href or '\x00' in href:
        return None
    raw = unquote(parts.path)
    if raw.startswith('/') or '\\' in raw or '\x00' in raw:
        return None
    path = posixpath.normpath(posixpath.join(posixpath.dirname(base), raw)) if raw else base
    if path in ('.', '..') or path.startswith('../'):
        return None
    return path, unquote(parts.fragment)


def xml(data):
    if b'<!ENTITY' in data.upper() or b'<!DOCTYPE' in data.upper():
        raise BookError('目录XML含不支持的实体或文档类型声明')
    return ET.fromstring(data)


class CleanChapter(HTMLParser):
    allowed = set('p div span h1 h2 h3 h4 h5 h6 b strong i em u s sub sup blockquote pre code ul ol li table thead tbody tfoot tr td th caption colgroup col br hr a img'.split())
    void = {'br', 'hr', 'img', 'col'}
    discard = {'head', 'script', 'style', 'iframe', 'object', 'embed', 'form', 'video', 'audio', 'template'}

    def __init__(self, book, member):
        super().__init__(convert_charrefs=True)
        self.book, self.member = book, member
        self.out, self.stack = [], []
        self.blocked = 0
        self.images = set()

    def handle_starttag(self, tag, attrs):
        tag = local(tag)
        if tag in self.discard:
            self.blocked += 1
        if self.blocked:
            return
        attrs = {local(k): v or '' for k, v in attrs}
        if tag == 'image':  # EPUB cover SVG wrapper: retain only its raster child.
            tag = 'img'
            attrs['src'] = attrs.get('href', '')
        if tag not in self.allowed:
            return
        safe = {}
        ident = attrs.get('id') or (attrs.get('name') if tag == 'a' else '')
        if ident:
            safe['id'] = ident
        if tag in {'td', 'th'}:
            for key in ['colspan', 'rowspan']:
                if attrs.get(key, '').isdigit() and 0 < int(attrs[key]) <= 1000:
                    safe[key] = attrs[key]
        if attrs.get('class'):
            classes = [c for c in attrs['class'].split() if c in {'ocr-notice', 'ocr-text', 'center', 'img'}]
            if classes:
                safe['class'] = ' '.join(classes)
        if tag == 'a':
            target = path_from(self.member, attrs.get('href', ''))
            if target and target[0] in self.book.chapter_ids:
                safe.update({'href': '#' + target[1], 'data-chapter': self.book.chapter_ids[target[0]], 'data-fragment': target[1]})
        if tag == 'img':
            target = path_from(self.member, attrs.get('src', ''))
            if not target or target[0] not in self.book.image_ids:
                return
            image_id = self.book.image_ids[target[0]]
            safe.update({'data-image': image_id, 'alt': attrs.get('alt') or '原书插图（按需加载）', 'loading': 'lazy'})
            self.images.add(image_id)
        self.out.append('<' + tag + ''.join(' ' + k + '="' + escape(v, quote=True) + '"' for k, v in safe.items()) + '>')
        if tag not in self.void:
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if local(tag) not in self.void:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        tag = local(tag)
        if self.blocked:
            if tag in self.discard:
                self.blocked -= 1
            return
        if tag in self.stack:
            while self.stack:
                item = self.stack.pop()
                self.out.append('</' + item + '>')
                if item == tag:
                    break

    def handle_data(self, data):
        if not self.blocked:
            self.out.append(escape(data))

    def result(self):
        return ''.join(self.out) + ''.join('</' + t + '>' for t in reversed(self.stack))


class Book:
    def __init__(self, data):
        self.data = data
        self.decoded_hash = hashlib.sha256(data).hexdigest()
        with ZipFile(BytesIO(data)) as archive:
            members = archive.infolist()
            if len(members) > 3000 or sum(m.file_size for m in members) > MAX_UNPACKED or any(m.file_size > MAX_MEMBER for m in members):
                raise BookError('EPUB超出安全解包限额')
            names = [m.filename for m in members]
            if len(set(names)) != len(names):
                raise BookError('EPUB含重复资源路径')
            self.names = set(names)
            container = xml(archive.read('META-INF/container.xml'))
            opf = next((n.get('full-path') for n in container.iter() if local(n.tag) == 'rootfile'), None)
            valid = path_from('', opf or '')
            if not valid or valid[0] not in self.names:
                raise BookError('EPUB缺少有效的OPF目录')
            self.opf = valid[0]
            package = xml(archive.read(self.opf))
            self.title = next((n.text for n in package.iter() if local(n.tag) == 'title'), '') or '未命名书籍'
            self.author = next((n.text for n in package.iter() if local(n.tag) == 'creator'), '') or ''
            self.description = next((n.text for n in package.iter() if local(n.tag) == 'description'), '') or ''
            self.manifest = {}
            for n in package.iter():
                if local(n.tag) == 'item':
                    member = path_from(self.opf, n.get('href', ''))
                    if member and member[0] in self.names:
                        self.manifest[n.get('id')] = (member[0], n.get('media-type', ''))
            spine = next((n for n in package.iter() if local(n.tag) == 'spine'), None)
            self.chapters = []
            if spine is not None:
                for n in spine:
                    item = self.manifest.get(n.get('idref'))
                    if item and item[1] in {'application/xhtml+xml', 'text/html'} and item[0] not in self.chapters:
                        self.chapters.append(item[0])
            if not self.chapters:
                raise BookError('EPUB没有可阅读的章节')
            self.chapter_ids = {member: f'c{i:04}' for i, member in enumerate(self.chapters)}
            self.images = {f'i{i:04}': item for i, item in enumerate(self.manifest.values()) if item[1] in RASTER}
            self.image_ids = {item[0]: ident for ident, item in self.images.items()}
            self.toc = []
            ncx = self.manifest.get(spine.get('toc')) if spine is not None else None
            if ncx:
                nav = xml(archive.read(ncx[0]))
                def walk(node, depth=0):
                    for n in node:
                        if local(n.tag) == 'navpoint':
                            label = next((t.text for t in n.iter() if local(t.tag) == 'text'), '') or ''
                            content = next((t.get('src', '') for t in n if local(t.tag) == 'content'), '')
                            target = path_from(ncx[0], content)
                            if target and target[0] in self.chapter_ids:
                                self.toc.append({'chapter': self.chapter_ids[target[0]], 'fragment': target[1], 'title': label, 'depth': depth})
                            walk(n, depth+1)
                        elif local(n.tag) == 'navmap':
                            walk(n, depth)
                walk(nav)
            self.labels = {}
            for entry in self.toc:
                self.labels.setdefault(entry['chapter'], entry['title'])
            # Spine is the complete order, including unlisted segments and enhancement notes.
            for member in self.chapters:
                ident = self.chapter_ids[member]
                if ident not in self.labels:
                    raw = archive.read(member).decode('utf-8-sig')
                    title = re.search(r'<(?:\w+:)?title[^>]*>(.*?)</(?:\w+:)?title>', raw, re.S | re.I)
                    self.labels[ident] = re.sub('<[^>]+>', '', title.group(1)).strip() if title else ''
                    if not self.labels[ident]:
                        self.labels[ident] = '正文分节 ' + str(self.chapters.index(member)+1)

    def read(self, member):
        with ZipFile(BytesIO(self.data)) as archive:
            return archive.read(member)

    def contents(self):
        return {'title': self.title, 'author': self.author, 'description': self.description,
                'decoded_sha256': self.decoded_hash, 'toc': self.toc,
                'chapters': [{'id': self.chapter_ids[m], 'title': self.labels[self.chapter_ids[m]]} for m in self.chapters]}

    def chapter(self, ident):
        if not re.fullmatch(r'c\d{4}', ident) or int(ident[1:]) >= len(self.chapters):
            raise KeyError(ident)
        member = self.chapters[int(ident[1:])]
        parser = CleanChapter(self, member)
        parser.feed(self.read(member).decode('utf-8-sig'))
        parser.close()
        return {'id': ident, 'title': self.labels[ident], 'html': parser.result(), 'images': sorted(parser.images)}

    def image(self, ident):
        member, mime = self.images[ident]
        data = self.read(member)
        # Never emit HTML/SVG under a raster MIME, even for a misleading OPF entry.
        valid = ((mime == 'image/jpeg' and data.startswith(b'\xff\xd8\xff')) or
                 (mime == 'image/png' and data.startswith(b'\x89PNG\r\n\x1a\n')) or
                 (mime == 'image/gif' and data.startswith((b'GIF87a', b'GIF89a'))) or
                 (mime == 'image/webp' and data.startswith(b'RIFF') and data[8:12] == b'WEBP'))
        if not valid:
            raise BookError('插图格式与资源声明不符')
        return data, mime


@lru_cache(maxsize=2)
def _cached(blob_path, sha):
    path = Path(blob_path)
    if path.stat().st_size > MAX_PAYLOAD:
        raise BookError('书籍载荷超过读取限额')
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != sha:
        raise BookError('书籍存储SHA校验失败')
    try:
        data = base64.b64decode(b''.join(raw.split()), validate=True)
        return Book(data)
    except (binascii.Error, BadZipFile, ET.ParseError, UnicodeDecodeError, KeyError, StopIteration) as exc:
        raise BookError('无法解析有效的EPUB书籍') from exc


def open_book(conn, name, version=None):
    cur = evolutions.current(conn, name)
    if cur is None:
        raise KeyError(name)
    if version is None:
        row = cur
    else:
        item = conn.execute('SELECT * FROM evo_versions WHERE name=? AND version=?', (name, version)).fetchone()
        if item is None:
            raise KeyError(name)
        row = dict(item)
    if not name.lower().endswith('.epub.b64') or row.get('ref') or not row.get('hash'):
        raise BookError('此资产不是已保存的EPUB编码文件')
    book = _cached(str(evolutions._blob_path(row['hash'])), row['hash'])
    metadata = {k: row[k] for k in ['name', 'version', 'hash', 'project_id']}
    metadata.update({'base_version': cur['version'], 'deleted_at': cur.get('deleted_at') or '',
                     'renamed_to': cur.get('renamed_to') or '', 'editable': False, 'editable_reason': 'book',
                     'reader_available': True, 'content': '', 'ref': row.get('ref') or ''})
    return book, metadata
