"""Build the static pages, one per language: / (English), /fr/, /mg/, /ru/.

Usage:  python src/build.py
Then commit the generated index.html files with the rest. GitHub Pages serves them as they are.

To add a language: add src/i18n/xx.json (same keys as en.json) and an entry in LANGS.
"""
import html
import json
import os
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'src')
SITE = 'https://manoafa.github.io'
EMAIL = 'manoafa@vk.com'

# code, URL path, code shown in the picker, Open Graph locale
LANGS = [
    ('en', '/', 'EN', 'en_US'),
    ('fr', '/fr/', 'FR', 'fr_FR'),
    ('mg', '/mg/', 'MG', 'mg_MG'),
    ('ru', '/ru/', 'RU', 'ru_RU'),
]

# Projects in the order shown. `link` is None when the project has no public address.
PROJECTS = [
    ('sinnov', 'sinnov.jpg', 'https://sinnov.info/', 'Next.js · Canvas · CI/CD'),
    ('learning', 'iscam-home.jpg', 'https://learning.iscam.mg/', 'LMS · PHP · SQL'),
    ('rnr', 'rnr-desktop.jpg', 'https://rnr.mg/', 'WordPress · SEO'),
    ('owazis', 'owazis-desktop.jpg', 'https://owazis.com/', 'Brand site · B2B'),
    ('tour', 'iscam-360.jpg', None, '360° · WebGL'),
    ('admissions', 'iscam-admissions.jpg', None, 'Forms · UX'),
    ('embassy', 'embassy.jpg', None, 'HTML · CSS · JS'),
]
WORK = [1, 2, 3, 4, 5, 6]
STUDY = [7, 8, 9]
SAYS = [(1, 'iscam.png'), (2, 'RnR.png'), (3, 'RMK.png')]
TOOLS = [
    ['Next.js', 'React', 'TypeScript', 'Tailwind CSS', 'WebGL', 'Canvas', 'Framer Motion', 'HTML5', 'CSS3 / SCSS', 'JavaScript'],
    ['PHP', 'WordPress', 'Python', 'SQL', 'Docker', 'Linux', 'nginx', 'GitHub Actions', 'Git', 'Java', 'C / C++', 'Android', 'SEO'],
]


def esc(s):
    return html.escape(s, quote=True)


def render(code, path, short, locale, d, en, version):
    t = lambda k: d.get(k) or en[k]
    host = lambda u: u.split('//')[1].rstrip('/')

    projects = []
    for i, (key, img, link, stack) in enumerate(PROJECTS, 1):
        title = esc(t(f'p.{key}.t'))
        foot = (f'<a class="card__link" href="{link}" target="_blank" rel="noopener">{esc(t("work.visit"))} {esc(host(link))} <span aria-hidden="true">↗</span></a>'
                if link else f'<span class="card__link card__link--off">{esc(t("work.offline"))}</span>')
        projects.append(f'''<li class="card" data-tilt>
  <div class="card__shot"><span class="card__bar" aria-hidden="true"><i></i><i></i><i></i><b>{esc(host(link)) if link else title}</b></span><img src="/assets/img/work/{img}" alt="{title}" loading="lazy" width="1440" height="900"></div>
  <div class="card__body"><p class="card__tag"><span>{i:02d}</span> {esc(t(f"p.{key}.tag"))}</p><h3>{title}</h3><p>{esc(t(f"p.{key}.d"))}</p><p class="card__stack">{esc(stack)}</p>{foot}</div>
</li>''')

    def jitem(n, kind):
        desc = t(f'j.{n}.d') if d.get(f'j.{n}.d', en[f'j.{n}.d']) else ''
        return f'''<li class="jitem reveal" data-kind="{kind}"><span class="jitem__when">{esc(t(f"j.{n}.when"))}</span><div><h3>{esc(t(f"j.{n}.t"))}</h3><p class="jitem__org">{esc(t(f"j.{n}.org"))}</p>{f"<p>{esc(desc)}</p>" if desc else ""}</div></li>'''

    journey = [f'<li class="jhead reveal">{esc(t("journey.work"))}</li>'] + [jitem(n, 'work') for n in WORK]
    journey += [f'<li class="jhead reveal">{esc(t("journey.study"))}</li>'] + [jitem(n, 'study') for n in STUDY]

    says = [f'''<figure class="quote reveal"><span class="quote__mark" aria-hidden="true">“</span><blockquote>{esc(t(f"say.{n}.q"))}</blockquote>
  <figcaption><img src="/assets/img/clients/{logo}" alt="" width="44" height="44" loading="lazy"><span><b>{esc(t(f"say.{n}.n"))}</b>{esc(t(f"say.{n}.r"))}</span></figcaption></figure>''' for n, logo in SAYS]

    rows = []
    for r, row in enumerate(TOOLS):
        items = ''.join(f'<li>{esc(x)}</li>' for x in row)
        rows.append(f'<div class="marquee{" marquee--rev" if r % 2 else ""}" aria-hidden="{"true" if r else "false"}"><ul>{items}</ul><ul aria-hidden="true">{items}</ul></div>')

    hreflang = '\n'.join(f'<link rel="alternate" hreflang="{c}" href="{SITE}{p}">' for c, p, _, _ in LANGS)
    hreflang += f'\n<link rel="alternate" hreflang="x-default" href="{SITE}/">'
    langlist = ''.join(
        f'<li><a href="{p}" hreflang="{c}" lang="{c}" data-lang="{c}"{" aria-current=\"page\"" if c == code else ""}>{esc(json.load(open(os.path.join(SRC, "i18n", c + ".json"), encoding="utf-8"))["lang.name"])}</a></li>'
        for c, p, _, _ in LANGS)

    # Only the English page (the root) sends a first-time visitor to their own language.
    redirect = ''
    if code == 'en':
        m = {c: p for c, p, _, _ in LANGS if c != 'en'}
        redirect = ('<script>try{var p=localStorage.getItem("lang"),m=' + json.dumps(m, separators=(',', ':')) +
                    ';if(!p){var L=navigator.languages||[navigator.language];for(var i=0;i<L.length;i++){var c=(L[i]||"").slice(0,2).toLowerCase();'
                    'if(c==="en")break;if(m[c]){location.replace(m[c]+location.hash);break}}}else if(m[p])location.replace(m[p]+location.hash)}catch(e){}</script>')

    jsonld = {
        '@context': 'https://schema.org',
        '@type': 'Person',
        'name': 'Manoa Fa',
        'url': SITE + '/',
        'image': SITE + '/assets/img/manoa.jpg',
        'jobTitle': t('hero.kicker'),
        'description': t('meta.desc'),
        'email': 'mailto:' + EMAIL,
        'worksFor': {'@type': 'Organization', 'name': 'S.Innovation', 'url': 'https://sinnov.info/'},
        'alumniOf': [{'@type': 'CollegeOrUniversity', 'name': 'Chandigarh University'},
                     {'@type': 'CollegeOrUniversity', 'name': 'Maharishi Markandeshwar University'}],
        'knowsLanguage': ['mg', 'fr', 'en', 'ru', 'hi'],
        'sameAs': ['https://www.linkedin.com/in/manoa-fa/', 'https://github.com/manoafa'],
    }

    blocks = {
        'hreflang': hreflang, 'langlist': langlist, 'redirect': redirect,
        'projects': '\n'.join(projects), 'journey': '\n'.join(journey),
        'testimonials': '\n'.join(says), 'tools': '\n'.join(rows),
        'jsonld': json.dumps(jsonld, ensure_ascii=False).replace('</', '<\\/'),
    }
    plain = {'lang': code, 'lang.code': short, 'url': SITE + path, 'home': path, 'email': EMAIL,
             'og.locale': locale, 'year': time.strftime('%Y'), 'v': version}

    out = open(os.path.join(SRC, 'template.html'), encoding='utf-8').read()
    for k, v in blocks.items():
        out = out.replace('{{@' + k + '}}', v)
    for k, v in plain.items():
        out = out.replace('{{' + k + '}}', esc(v))
    for k in en:
        out = out.replace('{{' + k + '}}', esc(t(k)))
    if '{{' in out:
        raise SystemExit(f'{code}: unknown placeholder near {out[out.index("{{"):out.index("{{") + 40]}')
    return out


def main():
    en = json.load(open(os.path.join(SRC, 'i18n', 'en.json'), encoding='utf-8'))
    version = time.strftime('%Y%m%d%H%M')
    for code, path, short, locale in LANGS:
        f = os.path.join(SRC, 'i18n', code + '.json')
        d = json.load(open(f, encoding='utf-8')) if os.path.exists(f) else {}
        missing = [k for k in en if k not in d]
        if code != 'en' and missing:
            print(f'{code}: {len(missing)} strings fall back to English: {", ".join(missing[:6])}')
        dest = os.path.join(ROOT, path.strip('/'), 'index.html') if path != '/' else os.path.join(ROOT, 'index.html')
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        open(dest, 'w', encoding='utf-8', newline='\n').write(render(code, path, short, locale, d, en, version))
        print('wrote', os.path.relpath(dest, ROOT))

    # Old links to /en/ go to the English home page.
    os.makedirs(os.path.join(ROOT, 'en'), exist_ok=True)
    open(os.path.join(ROOT, 'en', 'index.html'), 'w', encoding='utf-8', newline='\n').write(
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Manoa Fa</title>'
        f'<link rel="canonical" href="{SITE}/"><meta http-equiv="refresh" content="0; url=/">'
        '<script>localStorage.setItem("lang","en");location.replace("/")</script></head>'
        '<body><a href="/">Manoa Fa</a></body></html>\n')

    today = time.strftime('%Y-%m-%d')
    urls = ''.join(f'<url><loc>{SITE}{p}</loc><lastmod>{today}</lastmod></url>' for _, p, _, _ in LANGS)
    open(os.path.join(ROOT, 'sitemap.xml'), 'w', encoding='utf-8', newline='\n').write(
        f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n')
    open(os.path.join(ROOT, 'robots.txt'), 'w', encoding='utf-8', newline='\n').write(
        f'User-agent: *\nAllow: /\nSitemap: {SITE}/sitemap.xml\n')


if __name__ == '__main__':
    main()
