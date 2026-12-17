"""Generate the homepage's latest notices, archive and article pages from data/news.json."""
import argparse
import html
import json
import re
from collections import defaultdict
from datetime import date, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://komaki-kadoya.com"
HOME_LIMIT = 4
LOGO = "/images/optimized/kadoya-logo-lossless.webp"
CSS_VERSION = "20261217-archive"
# Embed the small shared stylesheet into generated pages so new-page styling
# is independent of stale CDN asset cache responses during deployment.
PAGE_STYLE = (ROOT / "news-pages.css").read_text()
POSTS = json.loads((ROOT / "data/news.json").read_text())
POSTS.sort(key=lambda p: p["date"], reverse=True)  # Same-day notices keep their editorial order.
SLUGS = {p["slug"] for p in POSTS}
if len(SLUGS) != len(POSTS):
    raise ValueError("Duplicate news slug")
for post in POSTS:
    assert re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", post["slug"]), post["slug"]
    date.fromisoformat(post["date"])
    assert post["variant"] in {"reservation", "holiday", "photo", "price", "notice"}
    if post.get("expires"):
        assert datetime.fromisoformat(post["expires"]).tzinfo is not None
    if post.get("related_slug"):
        assert post["related_slug"] in SLUGS
    if post.get("image"):
        assert post["image"]["src"].startswith("/images/")
        assert post["image"]["width"] > 0 and post["image"]["height"] > 0
    assert post.get("paragraphs")

def e(value):
    return html.escape(str(value), quote=True)

def route(post):
    return f'/news/{post["slug"]}/'

def time(post):
    return f'<time datetime="{e(post["date"])}">{e(post["date"].replace("-", "."))}</time>'

def expiry(post):
    return f' data-news-expires="{e(post["expires"])}"' if post.get("expires") else ""

def expired_badge(post):
    return f'<span class="archive-badge" data-news-expired-label="{e(post["expires"])}" hidden>期間終了</span>' if post.get("expires") else ""

def image(post, loading="lazy"):
    photo = post["image"]
    return f'<img src="{e(photo["src"])}" alt="{e(photo["alt"])}" width="{photo["width"]}" height="{photo["height"]}" loading="{loading}" decoding="async">'

def card(post, hidden=False):
    variant = post["variant"]
    if variant == "photo":
        visual = image(post) + f'<span class="news-photo-label">{e(post["kicker"])}</span>'
    else:
        title = "<br>".join(e(part) for part in post["visual_lines"])
        visual = f'<span class="news-kicker">{e(post["kicker"])}</span><span class="news-visual-title">{title}</span>'
        if post.get("sub_lines"):
            visual += '<span class="news-visual-sub">' + "<br>".join(e(part) for part in post["sub_lines"]) + '</span>'
    legacy = f' data-news-legacy="{e(post["legacy_fragment"])}"' if post.get("legacy_fragment") else ""
    return f'''      <article class="news-panel"{expiry(post)}{' hidden' if hidden else ''}>
        <a class="news-fabric" href="{route(post)}"{legacy}>
          <span class="news-visual news-visual-{variant}">{visual}</span>
          <span class="news-label">{time(post)}<span>{e(post["label"])} <span aria-hidden="true">›</span></span></span>
        </a>
      </article>'''

def homepage_section():
    # Render only the newest four. Timed posts disappear on the client's next page load.
    cards = "\n".join(card(p) for p in POSTS[:HOME_LIMIT])
    return f'''<section id="news" class="kadoya-news" aria-labelledby="news-heading">
  <h2 id="news-heading">角屋からの<br>お知らせ</h2>
  <div class="news-rail">
    <div class="news-bamboo" aria-hidden="true"></div>
    <div class="news-track" id="news-track" aria-label="お知らせを横にスライド" tabindex="0">
{cards}
    </div>
  </div>
  <div class="news-controls" hidden>
    <button type="button" class="news-prev" aria-label="前のお知らせ" aria-controls="news-track">‹</button>
    <div class="news-dots" role="group" aria-label="お知らせの選択"></div>
    <button type="button" class="news-next" aria-label="次のお知らせ" aria-controls="news-track">›</button>
  </div>
  <div class="news-list"><a class="news-list-link" href="/news/">お知らせ一覧 <span aria-hidden="true">›</span></a></div>
</section>'''

def page(title, path, description, content, post=None):
    full_title = title + "｜角屋"
    canonical = BASE + path
    pic = BASE + (post["image"]["src"] if post and post.get("image") else LOGO)
    crumb = '<a href="/">角屋</a><span aria-hidden="true">／</span>'
    if post:
        crumb += '<a href="/news/">お知らせ</a><span aria-hidden="true">／</span><span>詳細</span>'
    else:
        crumb += '<span aria-current="page">お知らせ</span>'
    return f'''<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{e(full_title)}</title><meta name="description" content="{e(description)}">
<link rel="canonical" href="{e(canonical)}"><meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="{'article' if post else 'website'}"><meta property="og:locale" content="ja_JP"><meta property="og:title" content="{e(full_title)}"><meta property="og:description" content="{e(description)}"><meta property="og:url" content="{e(canonical)}"><meta property="og:image" content="{e(pic)}"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.png"><style>{PAGE_STYLE}</style><script defer src="/news.js?v={CSS_VERSION}"></script></head>
<body class="news-page"><header class="news-page-header"><a href="/" aria-label="角屋 トップへ"><img src="{LOGO}" alt="角屋" width="2086" height="754"></a><a class="news-page-phone" href="tel:0568722127">電話する</a></header>
<main class="news-page-main"><nav class="news-breadcrumb" aria-label="パンくず">{crumb}</nav>
{content}
</main><footer class="news-page-footer"><a href="/">角屋 公式サイト</a><p>愛知県小牧市久保一色1038-1</p></footer></body></html>
'''

def archive():
    years = defaultdict(list)
    for p in POSTS:
        years[p["date"][:4]].append(p)
    groups = []
    for i, (year, posts) in enumerate(years.items()):
        items = "\n".join(f'''<li><a href="{route(p)}"><span class="archive-meta">{time(p)}{expired_badge(p)}</span><span class="archive-title">{e(p["title"])}<span aria-hidden="true">›</span></span></a></li>''' for p in posts)
        groups.append(f'<details class="archive-year"{" open" if i == 0 else ""}><summary>{year}年 <span>{len(posts)}件</span></summary><ul>{items}</ul></details>')
    content = '''<section class="news-page-intro"><h1>角屋からのお知らせ</h1></section>
<div class="archive-list">''' + "\n".join(groups) + '''</div>
<nav class="news-page-actions" aria-label="ページ移動"><a href="/">トップページへ戻る</a></nav>'''
    return page("お知らせ一覧", "/news/", "角屋の営業案内、ご予約、新メニューなどのお知らせ一覧です。", content)

def detail(post):
    description = post["paragraphs"][0]
    content = f'<article class="news-page-article"><header class="news-article-heading"><div class="archive-meta">{time(post)}{expired_badge(post)}</div><h1>{e(post["title"])}</h1></header>'
    if post.get("expires"):
        content += f'<p class="archived-notice" data-news-expired-label="{e(post["expires"])}" hidden>こちらは対象期間が終了したお知らせです。最新情報は<a href="/news/">お知らせ一覧</a>をご確認ください。</p>'
    if post.get("image"):
        content += f'<figure class="news-detail-photo">{image(post,"eager")}</figure>'
    content += "".join(f'<p>{e(p)}</p>' for p in post["paragraphs"])
    if post.get("schedule"):
        content += '<dl class="holiday-schedule">'
        for row in post["schedule"]:
            content += f'<div><dt>{e(row["date"])}</dt><dd>' + "<br>".join(e(line) for line in row["lines"]) + '</dd></div>'
        content += '</dl>'
    content += "".join(f'<p>{e(p)}</p>' for p in post.get("after_schedule", []))
    if post.get("related_slug"):
        content += f'<p class="news-related"><a href="/news/{e(post["related_slug"])}/">{e(post["related_label"])} ›</a></p>'
    content += '</article><nav class="news-page-actions" aria-label="ページ移動"><a href="/news/">お知らせ一覧へ戻る</a><a href="/">トップページへ戻る</a></nav>'
    return page(post["title"], route(post), description, content, post)

def replace_once(text, pattern, replacement):
    result, count = re.subn(pattern, lambda _: replacement, text, flags=re.S)
    if count != 1:
        raise RuntimeError(f"Expected one match, got {count}: {pattern}")
    return result

def homepage():
    source = (ROOT / "index.html").read_text()
    source = replace_once(source, r'<section id="news"(?=\s|>).*?</section>', homepage_section())
    notes = [p for p in POSTS if p.get("homepage_note")]
    assert len(notes) <= 1
    note = ""
    if notes:
        post = notes[0]
        n = post["homepage_note"]
        note = f'<p class="news-reservation-note"{expiry(post)}><strong>{e(n["heading"])}</strong>{e(n["body"])}<br><a href="{route(post)}">ご予約状況の詳細はこちら ›</a></p>'
    source = replace_once(source, r'<!-- news-reservation-note:start -->.*?<!-- news-reservation-note:end -->|<p class="news-reservation-note"[^>]*>.*?</p>', '<!-- news-reservation-note:start -->'+note+'<!-- news-reservation-note:end -->')
    return source

def sitemap():
    source = (ROOT / "sitemap.xml").read_text()
    source = re.sub(r'<url><loc>https://komaki-kadoya\.com/news/[^<]*</loc></url>\n?', "", source)
    paths = ["/news/"] + sorted(route(p) for p in POSTS)
    return source.replace("</urlset>", "".join(f'<url><loc>{BASE}{path}</loc></url>\n' for path in paths) + "</urlset>")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="Fail instead of writing stale generated files.")
    args = parser.parse_args()
    outputs = {ROOT / "index.html": homepage(), ROOT / "news/index.html": archive(), ROOT / "sitemap.xml": sitemap()}
    outputs.update({ROOT / "news" / p["slug"] / "index.html": detail(p) for p in POSTS})
    stale = []
    for file, content in outputs.items():
        if args.check:
            if not file.exists() or file.read_text() != content:
                stale.append(str(file.relative_to(ROOT)))
        else:
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(content)
    if stale:
        raise SystemExit("Stale generated news files: " + ", ".join(stale))
    print(f"News: {len(POSTS)} articles, at most {HOME_LIMIT} homepage curtains.")

if __name__ == "__main__":
    main()
