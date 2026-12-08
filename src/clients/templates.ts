// The e-mail templates the portals desk ships with. They live in the database (crm/templates) so they can be edited
// on the desk; when a template here gets a higher `rev`, the desk writes it over the stored one the next time it
// opens and keeps the text it replaced under `previous`, so an edit made on the desk can always be brought back.
// Variables: {{portal}}, {{contact}}, {{news}} (written by hand in the follow-up).

export interface Template { name: string; subject: string; body: string; rev?: number; previous?: { subject: string; body: string } }

const SIGNATURE = `Daniel Moya Teruel
soymachine@gmail.com
https://the-sunken-covenant.web.app`;

// What the game is today, shared by every pitch.
const GAME = `Two captains hide their fleets on parchment sea charts and fight it out turn by turn: three action points a turn, a hand of order cards, five commanders who each change how a battle plays, and the sea itself (wind that helps or stops square-rigged ships, storms, drifting tides, a closing maelstrom, and a Kraken summoned with covenant seals).`;

const FACTS = `- Play now: https://the-sunken-covenant.web.app
- Two modes: Classic (16×16 charts, five ships, 90 s turns) and Blitz (10×10 charts, four ships, 30 s turns, a match in a few minutes)
- Online 1v1 with a room code, or against the computer; a guided first battle
- Optional captain accounts with a log of every battle; guests play without signing up
- Fair by design: hidden fleets, and every online battle is checked from both captains' logs at the end; nothing for sale changes the odds
- English and Spanish; music, sound effects and ambience
- Desktop browsers; plain three.js and TypeScript, no plugins`;

const MADE = `How it is made: the six ships are modelled in Blender and shaded like a hand-inked engraving over a sea drawn as a living chart. The paintings (the order cards, the commanders' portraits and the interface) were generated with Meshy on a paid plan that grants commercial use, then edited by hand for the game. The sound effects and ambience are licensed royalty-free.`;

export const DEFAULT_TEMPLATES: Record<string, Template> = {
  approach: {
    rev: 2,
    name: 'First approach',
    subject: 'The Sunken Covenant — a 1v1 naval strategy game for {{portal}}',
    body: `Hi {{contact}},

I'm Daniel Moya, the developer of The Sunken Covenant, a turn-based 1v1 naval strategy game for the browser set in the age of sail, and I think it could be a good fit for {{portal}}.

${GAME}

${FACTS}

${MADE}

I'd love to know whether it fits {{portal}}, and what you would need from me: SDK integration, ads or rewarded moments, build size, exclusivity terms or anything else. I'm happy to adapt the build.

Thank you for your time,

${SIGNATURE}`,
  },
  armorgames: {
    rev: 2,
    name: 'Armor Games — sponsorship',
    subject: 'Sponsorship or timed exclusive: The Sunken Covenant, a 1v1 naval strategy game',
    body: `Hi {{contact}},

I'm Daniel Moya, the developer of The Sunken Covenant, a turn-based 1v1 naval strategy game for the browser. Armor Games has always been the home of thoughtful strategy games on the web, so I'd like to offer it to you before anyone else, either as a sponsorship (your branding in the game) or as a timed exclusive on armorgames.com.

${GAME}

${FACTS}

${MADE}

For Armor Games specifically:
- It is HTML5 only and runs in an iframe; online play goes through the game's own Firebase backend, so nothing is needed on your side
- I can add your logo and links to the splash and menus, a "More games" link, or a version that only runs on your domain for the length of an exclusive
- I can send you a private build and its size, and adapt it to whatever your site needs

Would you be interested in taking a look? If the publishing side has changed, I'd be grateful for a pointer to the right person.

Thank you for your time,

${SIGNATURE}`,
  },
  portalsdk: {
    rev: 2,
    name: 'Portal with SDK (CrazyGames, Poki, GameDistribution…)',
    subject: 'Submission: The Sunken Covenant — 1v1 naval strategy for {{portal}}',
    body: `Hi {{contact}},

I'd like to bring The Sunken Covenant to {{portal}}. It is a turn-based 1v1 naval strategy game for the browser, set in the age of sail.

${GAME}

${FACTS}

${MADE}

Your SDK would sit naturally in it: there are clean breaks for ads (between battles, on "Back to port", before a rematch), the gameplay start and stop events map onto the battle flow, and online play runs on the game's own backend. I would keep any rewarded ad away from anything that changes the odds. Blitz battles fit a short portal session; Classic is there for players who stay.

What would you need from me to start: a build uploaded to your developer portal, a QA pass, or a conversation first?

Thank you,

${SIGNATURE}`,
  },
  followup: {
    rev: 2,
    name: 'Follow-up (10 days later)',
    subject: 'Re: The Sunken Covenant — a 1v1 naval strategy game for {{portal}}',
    body: `Hi {{contact}},

Just a short follow-up on The Sunken Covenant, the 1v1 naval strategy game I wrote to you about. Since then I have {{news}}.

You can try it in a minute at https://the-sunken-covenant.web.app: Blitz against the computer is the quickest way in.

If it isn't a fit for {{portal}}, a quick no is very welcome too, so I can plan the release.

Thanks,

${SIGNATURE}`,
  },
};
