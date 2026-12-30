"""Lists and downloads a Google Drive folder that is shared with everyone who has the link. No account and no key.

The list comes from the plain page that Google gives for showing a folder inside another site. It is not a documented service:
if Google changes it, download the folder from Drive as ZIP files and give those to the import.
"""
import email.utils
import html
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

LIST = "https://drive.google.com/embeddedfolderview"
FILE = "https://drive.usercontent.google.com/download"
ENTRY = re.compile(r'<div class="flip-entry" id="entry-([\w-]+)"(.*?)(?=<div class="flip-entry" id="entry-|\Z)', re.S)


class DriveError(Exception):
    pass


def folder_id(link):
    """(id, resource key) of a link to a folder, or None."""
    found = re.search(r"drive\.google\.com/(?:drive/(?:u/\d+/)?(?:mobile/)?folders/|embeddedfolderview\?id=)([\w-]{10,})", link)
    key = re.search(r"[?&]resourcekey=([\w-]+)", link)
    return (found[1], key[1] if key else "") if found else None


def file_id(link):
    found = re.search(r"drive\.google\.com/(?:file/d/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{10,})", link)
    key = re.search(r"[?&]resourcekey=([\w-]+)", link)
    return (found[1], key[1] if key else "") if found else None


def fetch(url, headers=None):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", **(headers or {})}), timeout=60)


def read_list(page):
    """The entries on the page of one folder: {id, name, folder, doc, key}. A doc is a Google document, sheet or form: there is no file to download."""
    out = []
    for found, rest in ENTRY.findall(page):
        name = re.search(r'<div class="flip-entry-title">(.*?)</div>', rest, re.S)
        link = re.search(r'href="([^"]+)"', rest)
        address = html.unescape(link[1]) if link else ""
        key = re.search(r"[?&]resourcekey=([\w-]+)", address)
        out.append({"id": found, "name": html.unescape(name[1]).strip() if name else found, "folder": "/folders/" in address,
                    "doc": address.startswith("https://docs.google.com/"), "key": key[1] if key else ""})
    return out


def list_folder(folder, key="", path=(), seen=None):
    """All files in a folder and in the folders inside it: {id, name, doc, key, path}."""
    seen = set() if seen is None else seen
    if folder in seen:
        return
    seen.add(folder)
    query = urllib.parse.urlencode({"id": folder, **({"resourcekey": key} if key else {})})
    try:
        with fetch(f"{LIST}?{query}") as answer:
            page = answer.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as error:
        if error.code in (401, 403, 404):
            raise DriveError("Google shows this folder only to people who sign in. Is it yours? In Drive, open Share, and under General access choose \"Anyone with the link\". "
                             "Is it shared only with you? Download it from Drive in your browser, and import the ZIP files") from None
        raise DriveError(f"Google answered with an error ({error.code}). Try again in a few minutes") from None
    except OSError as error:
        raise DriveError(f"no connection to Google Drive ({error})") from None
    if "flip-entries" not in page:
        raise DriveError("Google's page looks different from what this tool knows. Download the folder as ZIP files, and import those")
    for entry in read_list(page):
        if entry["folder"]:
            yield from list_folder(entry["id"], entry["key"], (*path, entry["name"]), seen)
        else:
            yield {"id": entry["id"], "name": entry["name"], "doc": entry["doc"], "key": entry["key"], "path": path}


def given_name(header):
    """The file name in a Content-Disposition header. Hebrew names come in the filename* form."""
    if found := re.search(r"filename\*=UTF-8''([^;]+)", header, re.I):
        return urllib.parse.unquote(found[1])
    found = re.search(r'filename="([^"]*)"', header)
    return found[1].encode("latin-1", "replace").decode("utf-8", "replace") if found else ""


def download(file, target, key="", tries=4, wait=3.0, progress=None):
    """Writes one file to `target`, and goes on from the same place after a broken connection. Returns the name that Drive gives it."""
    query = urllib.parse.urlencode({"id": file, "export": "download", "confirm": "t", **({"resourcekey": key} if key else {})})
    part = target.with_name(target.name + ".part")
    name = ""
    for attempt in range(tries):
        have = part.stat().st_size if part.exists() else 0
        try:
            with fetch(f"{FILE}?{query}", {"Range": f"bytes={have}-"} if have else {}) as answer:
                if "text/html" in answer.headers.get("Content-Type", ""):
                    raise DriveError("Google sent a page instead of the file: it isn't shared with everyone who has the link, or it was downloaded too many times today")
                if have and answer.status != 206:
                    have = 0
                total = have + int(answer.headers.get("Content-Length") or 0)
                name = given_name(answer.headers.get("Content-Disposition", "")) or name
                changed = answer.headers.get("Last-Modified")
                with open(part, "ab" if have else "wb") as out:
                    while chunk := answer.read(1 << 20):
                        out.write(chunk)
                        have += len(chunk)
                        if progress:
                            progress(have, total)
            if total and have < total:
                raise OSError("the connection was cut")
            if changed:
                when = email.utils.parsedate_to_datetime(changed).timestamp()
                os.utime(part, (when, when))
            part.replace(target)
            return name
        except urllib.error.HTTPError as error:
            if error.code == 416:  # what is here is as long as the file, or longer
                part.unlink(missing_ok=True)
            if error.code in (401, 403, 404):
                raise DriveError(f"Google doesn't give this file ({error.code}). Check that the folder is shared with everyone who has the link") from None
            problem = error
        except OSError as error:
            problem = error
        time.sleep(wait * (attempt + 1))
    raise DriveError(f"the download stopped {tries} times ({problem}). Run the same command again, and it goes on from there")
