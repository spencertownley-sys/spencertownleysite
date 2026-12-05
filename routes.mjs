// Server-side head tags for each app route, so crawlers and link previews get a distinct page
// per section (the client only changes document.title). server.mjs injects these into the
// HTML shell, scripts/sitemap.mjs builds dist/sitemap.xml from them, and any path not listed
// here gets a real 404.
// Keep the paths in step with `sections` in src/content/site.ts. House style: no em dashes.

export const ORIGIN = 'https://spencertownley.com'
export const NAME = 'Spencer Townley'

/**
 * path -> { title, description, sitemap? }
 * `title` is the section title; " | Spencer Townley" is added, as the client does.
 * `sitemap: false` keeps a placeholder page out of the sitemap until it has real content.
 */
export const routes = {
  '/': {
    title: 'Spencer Townley | Product, AI, and process improvement',
    description:
      'Spencer Townley: product management, strategy, AI, and process improvement. Side projects, resume, photography, video, music, and 47 countries of trip planning.',
  },
  '/work': {
    title: 'Career and resume',
    description:
      "Spencer Townley's career and resume: product management, strategy, applied AI, and process improvement. He finds where work gets stuck and builds the fix.",
  },
  '/projects': {
    title: 'Side projects, shipped',
    description:
      'Side projects Spencer Townley built with AI: Seahawks Points Pool, Make That, Shortlist, and Downbeat. Each one exists because a real problem kept bugging him.',
  },
  '/photography': {
    title: 'Photography',
    description:
      'Photography by Spencer Townley: family portraits, studio sessions, landscapes, and wildlife. More work at Townley Photography in the Seattle and Tacoma area.',
  },
  '/video': {
    title: 'Videography',
    description: 'Videography by Spencer Townley: the same eye as the photography, in moving pictures. A new reel is being cut together now.',
  },
  '/youtube': {
    title: 'YouTube',
    description: "Spencer Townley on YouTube at @spencertownley. Videos go up when there's something worth showing.",
  },
  '/music': {
    title: 'Now playing: Spotted Zebra',
    description:
      "Spencer Townley holds down the low end in Spotted Zebra, Seattle's party rock cover band, loud enough to get the whole room singing along.",
  },
  '/countries': {
    title: '47 countries and counting',
    description: 'An interactive map of the 47 countries Spencer Townley has visited so far, and why seeing the world is the thing he would never give up.',
  },
  '/trips': {
    title: 'Trip planning',
    description:
      "How Spencer Townley puts an itinerary together: the brief, an easy first day, the anchor, a deliberate slack day, and the debrief. Hand him a wish list.",
  },
  '/games': {
    title: 'Game shelf',
    description:
      'Small games by Spencer Townley: Jimothy, a Ballard raccoon platformer; More., a paperclip maximizer story game; and Smoosh, a physics merge game.',
  },
  '/links': {
    title: "Everything I've planted",
    description: 'Every project and profile from Spencer Townley in one place: side projects, games, photography, the band, and social links.',
  },
  '/thinking/how-i-build': {
    title: 'How I build',
    description:
      'How Spencer Townley builds: start with a real annoyance, ship the smallest version that works, put it in front of people with the problem, keep what they use.',
  },
  '/thinking/framework': {
    title: 'A framework I keep coming back to',
    description: 'A framework Spencer Townley keeps coming back to for product and process work.',
    sitemap: false,
  },
  '/thinking/currently': {
    title: 'Currently obsessed with',
    description: "Whatever has Spencer Townley's attention right now.",
    sitemap: false,
  },
  '/thinking/travel-and-planning': {
    title: 'Why travel changes how I plan',
    description:
      'Why travel changes how Spencer Townley plans: map the dependencies, find the bottleneck, and build in slack, on the road and at work.',
  },
}

/** Full <title> for a route, matching what the client sets. */
export function pageTitle(path) {
  const r = routes[path]
  if (!r) return `Page not found | ${NAME}`
  return path === '/' ? r.title : `${r.title} | ${NAME}`
}
