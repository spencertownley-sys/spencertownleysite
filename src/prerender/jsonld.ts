// Structured data for each prerendered route. scripts/prerender.mjs puts it in the page head.
// Person and WebSite are on every page; each page adds its own node (ProfilePage on the home
// page, ItemLists where the content is a list of things Spencer made). House style: no em dashes.

import { games, links, photography, projects, sectionForPath, site, work } from '../content/site'

export interface PageMeta {
  /** The full <title>, as the server and the client set it. */
  title: string
  description: string
  /** Absolute canonical URL. */
  url: string
}

type Node = Record<string, unknown>

export const ORIGIN = 'https://spencertownley.com'
const PERSON_ID = `${ORIGIN}/#person`
const WEBSITE_ID = `${ORIGIN}/#website`
const person = { '@id': PERSON_ID }

export const personNode: Node = {
  '@type': 'Person',
  '@id': PERSON_ID,
  name: site.name,
  url: `${ORIGIN}/`,
  email: `mailto:${site.email}`,
  jobTitle: site.role,
  description:
    'Spencer Townley works across product management, strategy, applied AI, and process improvement. He finds where work gets stuck and builds the thing that fixes it.',
  knowsAbout: [...work.focus, 'Photography', 'Videography', 'Trip planning'],
  homeLocation: { '@type': 'Place', name: 'Washington State' },
  sameAs: [
    links.linkedin.url,
    links.github.url,
    links.travelInstagram.url,
    links.photoInstagram.url,
    links.youtube.url,
    links.photoSite.url,
  ],
}

const websiteNode: Node = {
  '@type': 'WebSite',
  '@id': WEBSITE_ID,
  url: `${ORIGIN}/`,
  name: site.name,
  inLanguage: 'en',
  publisher: person,
}

const absolute = (href: string) => (href.startsWith('/') ? ORIGIN + href : href)

function itemList(name: string, items: Node[]): Node {
  return {
    '@type': 'ItemList',
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, item })),
  }
}

/** The page's own node: what kind of page it is and, where it fits, the list it presents. */
function pageNode(path: string, meta: PageMeta): Node {
  const page: Node = {
    '@type': 'WebPage',
    '@id': `${meta.url}#webpage`,
    url: meta.url,
    name: meta.title,
    description: meta.description,
    inLanguage: 'en',
    isPartOf: { '@id': WEBSITE_ID },
    about: person,
  }
  if (path === '/') return { ...page, '@type': 'ProfilePage', mainEntity: person }

  const section = sectionForPath(path)
  page.breadcrumb = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: site.name, item: `${ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: section?.title ?? meta.title, item: meta.url },
    ],
  }

  switch (section?.id) {
    case 'work':
      // The career and resume page is about Spencer himself.
      return { ...page, '@type': 'ProfilePage', mainEntity: person }
    case 'projects':
      return {
        ...page,
        '@type': 'CollectionPage',
        mainEntity: itemList(
          'Side projects',
          projects.map((p) => ({
            '@type': 'CreativeWork',
            name: p.name,
            url: p.url,
            description: p.description,
            keywords: p.tags.join(', '),
            creator: person,
          })),
        ),
      }
    case 'games':
      return {
        ...page,
        '@type': 'CollectionPage',
        mainEntity: itemList(
          'Games',
          games.items
            .filter((g) => g.title && g.url)
            .map((g) => ({
              '@type': 'VideoGame',
              name: g.title,
              url: absolute(g.url!),
              description: g.blurb,
              gamePlatform: 'Web browser',
              creator: person,
            })),
        ),
      }
    case 'photography':
      return {
        ...page,
        '@type': 'ImageGallery',
        image: photography.portraits.map((p) => ({
          '@type': 'ImageObject',
          contentUrl: absolute(p.src),
          caption: p.caption,
          description: p.alt,
          width: p.w,
          height: p.h,
          creator: person,
        })),
      }
    case 'links':
      return { ...page, '@type': 'CollectionPage' }
    default:
      return page
  }
}

/** The JSON-LD graph for a route, as a string safe to put inside a <script> element. */
export function jsonLd(path: string, meta: PageMeta): string {
  const graph = { '@context': 'https://schema.org', '@graph': [personNode, websiteNode, pageNode(path, meta)] }
  return JSON.stringify(graph).replace(/</g, '\\u003c')
}
