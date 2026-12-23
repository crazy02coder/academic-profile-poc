"""macOS WebKit needs its own main thread. No NSWindow is created."""
import json
import re
import sys
import time

import AppKit
import Foundation as F
import WebKit

from .scopus import _lookup_url, _AUTHOR_LINKS, BASE, EID, Unavailable, _allowed, _eid, _ROWS, link


class Navigation(F.NSObject):
    failure = ''

    def webView_decidePolicyForNavigationResponse_decisionHandler_(self, view, response, decide):
        if response.isForMainFrame():
            http = response.response()
            if not _allowed(str(http.URL().absoluteString())):
                self.failure = 'Scopus kurum oturumu gerekiyor.'
            elif http.statusCode() >= 400:
                self.failure = f'Scopus erişimi sağlanamadı (HTTP {http.statusCode()}).'
        decide(0 if self.failure else 1)


def read(key):
    author = bool(re.fullmatch(r'\d{6,15}', key))
    lookup = key.startswith("lookup:")
    if not lookup and not author and not EID.fullmatch(key):
        raise Unavailable('Geçersiz Scopus kimliği.')
    url = _lookup_url(key) if lookup else BASE + '/authid/detail.uri?authorId=' + key if author else link(key)
    app = AppKit.NSApplication.sharedApplication()
    app.setActivationPolicy_(AppKit.NSApplicationActivationPolicyProhibited)
    nav = Navigation.alloc().init()
    view = WebKit.WKWebView.alloc().initWithFrame_configuration_(
        F.NSMakeRect(0, 0, 1280, 820), WebKit.WKWebViewConfiguration.new())
    view.setNavigationDelegate_(nav)
    view.loadRequest_(F.NSURLRequest.requestWithURL_(F.NSURL.URLWithString_(url)))

    def pump(seconds):
        F.NSRunLoop.currentRunLoop().runUntilDate_(F.NSDate.dateWithTimeIntervalSinceNow_(seconds))
        if nav.failure:
            raise Unavailable(nav.failure)

    def evaluate(script):
        result = []
        def complete(value, error):
            result.append(None if error else value)
        view.evaluateJavaScript_completionHandler_(script, complete)
        while not result:
            pump(.025)
        return result[0]

    def wait(script, timeout=18):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            pump(.2)
            if view.URL() and _allowed(str(view.URL().absoluteString())):
                value = evaluate(script)
                if value:
                    return value
        raise Unavailable('Scopus sayfasında beklenen bilgiler yüklenmedi.')

    if lookup:
        return json.loads(wait('(' + _AUTHOR_LINKS + ')()'))
    if not author:
        wait('document.querySelector(\'[data-testid="publication-titles"], main h1\')?.innerText')
        started = time.monotonic()
        while time.monotonic() - started < 4:
            if evaluate("""!!document.querySelector('[data-testid="document-details-abstract"] p')?.innerText &&
                /[0-9]/.test(document.querySelector('[data-testid="count-label-and-value"]')?.innerText || '')"""):
                break
            pump(.2)
        if _eid(str(view.URL().absoluteString())) != key:
            raise Unavailable('Scopus kayıt kimliği eşleşmedi.')
        return {'html': wait('document.documentElement.outerHTML', 3)}

    text = wait(r"""/Documents\s*\([\d,]+\)/.test(document.body.innerText) &&
                   /Scopus ID:\s*\d+/i.test(document.body.innerText) && document.body.innerText""")
    if not re.search(r'Scopus ID:\s*' + key + r'\b', text, re.I):
        raise Unavailable('Scopus yazar kimliği doğrulanamadı.')
    total = int(re.search(r'Documents\s*\(([\d,]+)\)', text)[1].replace(',', ''))
    rows = {}
    if total:
        wait('Object.keys((' + _ROWS + ')()).length')
        size = evaluate("""(() => {
            const select = document.querySelector('select:has(option[value="200"])');
            if (!select) return 10;
            select.value = '200';
            select.dispatchEvent(new Event('change',{bubbles:true}));
            return 200;
        })()""")
        while len(rows) < total:
            target = min(size or 10, total - len(rows))
            script = """(() => {
                const rows = (%s)(), seen = new Set(%s);
                return Object.keys(rows).filter(k=>!seen.has(k)).length >= %d && JSON.stringify(rows);
            })()""" % (_ROWS, json.dumps(list(rows)), target)
            rows.update(json.loads(wait(script)))
            if len(rows) >= total:
                break
            if not evaluate(r"""(() => {
                const next = [...document.querySelectorAll('button:enabled')].find(b =>
                    /^Next( page)?$/i.test(b.getAttribute('aria-label') || b.innerText.trim()));
                if (!next) return false;
                next.click(); return true;
            })()"""):
                break
    return {'rows': rows, 'total': total}


if __name__ == '__main__':
    try:
        print(json.dumps(read(sys.argv[1]), ensure_ascii=False))
    except Unavailable as exc:
        print(json.dumps({'error': str(exc)}))
