// Build-time prerender: the text of each route as plain semantic HTML, so crawlers, link
// previews and AI bots get real content without running JavaScript. scripts/prerender.mjs
// bundles this file for Node, renders every route in routes.mjs, and server.mjs puts the
// result inside #root. The client's createRoot clears #root on its first render, and until
// then the snapshot is display: none (index.html), so visitors with JavaScript see no change.
// Without JavaScript, a <noscript> style in index.html shows it as a readable page.
//
// The section bodies are the same components the panels render (src/panels/sections.tsx),
// so the copy has one source. House style: no em dashes.

import { renderToStaticMarkup } from 'react-dom/server'
import { links, linkGarden, projects, sectionForPath, sections, site, work, type LeafGroup } from '../content/site'
import { sectionContent } from '../panels/sections'
import { jsonLd, type PageMeta } from './jsonld'

export type { PageMeta }

/** Sections with real content; placeholder pages stay out of the nav, as they stay out of the sitemap. */
const PLACEHOLDERS = new Set(['framework', 'currently'])
const navSections = sections.filter((s) => !PLACEHOLDERS.has(s.id))

function Nav() {
  return (
    <nav aria-label="Sections">
      <ul>
        <li>
          <a href="/">Home</a>
        </li>
        {navSections.map((s) => (
          <li key={s.id}>
            <a href={s.path}>{s.title}</a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function Footer() {
  const profiles = [links.linkedin, links.github, links.youtube, links.travelInstagram, links.photoInstagram, links.photoSite]
  return (
    <footer>
      <p>
        Say hello: <a href={`mailto:${site.email}`}>{site.email}</a>
      </p>
      <ul>
        {profiles.map((l) => (
          <li key={l.url}>
            <a href={l.url}>{l.label}</a>
          </li>
        ))}
      </ul>
    </footer>
  )
}

function Home() {
  return (
    <>
      <h1>
        {site.name}: {site.role}
      </h1>
      <p className="lead">{site.intro}</p>
      <p>{work.lead}</p>
      <ul className="chips" aria-label="Focus areas">
        {work.focus.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      <h2>Side projects, shipped</h2>
      <ul>
        {projects.map((p) => (
          <li key={p.id}>
            <a href={p.url}>{p.name}</a>: {p.description}
          </li>
        ))}
      </ul>
      <h2>Look around</h2>
      <ul>
        {navSections.map((s) => (
          <li key={s.id}>
            <a href={s.path}>{s.title}</a>: {s.subtitle}
          </li>
        ))}
      </ul>
    </>
  )
}

function LinksPage() {
  const groups = Object.entries(linkGarden.groups) as [LeafGroup, string][]
  return (
    <>
      {groups.map(([group, label]) => (
        <section key={group}>
          <h2>{label}</h2>
          <ul>
            {linkGarden.leaves
              .filter((l) => l.group === group)
              .map((l) => (
                <li key={l.id}>
                  <a href={l.href}>{l.name}</a>: {l.sub}
                </li>
              ))}
          </ul>
        </section>
      ))}
    </>
  )
}

function Body({ path }: { path: string }) {
  if (path === '/') return <Home />
  const section = sectionForPath(path)
  if (!section) {
    return (
      <>
        <h1>Page not found</h1>
        <p>
          There is nothing at this address. Start from the <a href="/">home page</a>, or pick a section below.
        </p>
      </>
    )
  }
  const Content = section.id === 'links' ? LinksPage : sectionContent[section.id]
  return (
    <>
      <h1>{section.title}</h1>
      <p className="pr-sub">{section.subtitle}</p>
      <Content />
    </>
  )
}

function Snapshot({ path }: { path: string }) {
  return (
    <div id="prerender">
      <header>
        <p className="pr-site">
          <a href="/">{site.name}</a>
        </p>
        <Nav />
      </header>
      <main>
        <article>
          <Body path={path} />
        </article>
      </main>
      <Footer />
    </div>
  )
}

/** Paths that have a section of their own (plus the home page). */
export const paths = ['/', ...sections.map((s) => s.path)]

/**
 * The snapshot HTML for a path and its JSON-LD. `meta` is null for the not-found page,
 * which gets no structured data.
 */
export function renderPage(path: string, meta: PageMeta | null): { html: string; jsonLd: string | null } {
  return {
    html: renderToStaticMarkup(<Snapshot path={path} />),
    jsonLd: meta ? jsonLd(path, meta) : null,
  }
}
