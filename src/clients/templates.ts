// The e-mail templates the portals desk ships with. They live in the database (crm/templates) so they can be edited
// on the desk; when a template here gets a higher `rev`, the desk writes it over the stored one the next time it
// opens and keeps the text it replaced under `previous`, so an edit made on the desk can always be brought back.
// Variables: {{portal}}, {{contact}}, {{news}} (written by hand in the follow-up).

export interface Template { name: string; subject: string; body: string; rev?: number; previous?: { subject: string; body: string } }

const SIGNATURE = `Daniel Moya Teruel
dani.moya.teruel@gmail.com
https://the-sunken-covenant.web.app`;

// What the game is today, shared by every pitch.
const GAME = `Two captains hide their fleets on parchment sea charts and fight it out turn by turn: three action points a turn, a hand of order cards, five commanders who each change how a battle plays, and the sea itself (wind that helps or stops square-rigged ships, storms, drifting tides, a closing maelstrom, and a Kraken summoned with covenant seals).`;

const FACTS = `- Play now: https://the-sunken-covenant.web.app
- Two modes: Classic (16×16 charts, five ships, 90 s turns) and Blitz (10×10 charts, four ships, 30 s turns, a match in a few minutes)
- Three ways to find a rival: the computer (the first battle is guided), a quick match against any captain at sea, or a private room shared with a 4-letter code
- Between strangers, messages are limited to set phrases, so there is no free chat to moderate; if a rival leaves, the other can claim the victory
- Optional captain accounts with a log of every battle; guests play without signing up
- Fair by design: hidden fleets, and every online battle is checked from both captains' logs at the end; nothing for sale changes the odds
- English and Spanish; music, sound effects and ambience
- Desktop browsers; plain three.js and TypeScript, no plugins`;

const MADE = `How it is made: the six ships are modelled in Blender and shaded like a hand-inked engraving over a sea drawn as a living chart. The card art, the commanders' portraits, the interface pictures and a few small 3D props (the treasure chest, the covenant seal and the gull) were generated with Meshy on a paid plan that grants commercial use, then edited by hand for the game. The code was written with the help of Claude (Anthropic). The sound effects and ambience are licensed royalty-free. Full credits: https://the-sunken-covenant.web.app/credits.html`;

export const DEFAULT_TEMPLATES: Record<string, Template> = {
  approach: {
    rev: 3,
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
    rev: 3,
    name: 'Armor Games — sponsorship',
    subject: 'The Sunken Covenant — a 1v1 naval strategy game for Armor Games',
    body: `Hi Armor Games team,

I'm Dani Moya, and I'd love for you to play The Sunken Covenant, a turn-based 1v1 naval strategy game for the browser, set in the age of sail.

Two captains hide their fleets on sea charts and fight it out with action points, a hand of order cards and the weather: wind that helps or stops square-rigged ships, storms, drifting tides, a closing maelstrom, and a Kraken summoned with covenant seals. Five commanders change how each battle plays. It is rendered in 3D with an engraved, hand-inked look, with its own music, sound and sea ambience.

How to play it:
- https://the-sunken-covenant.web.app (desktop browser; no download, no sign-in needed)
- Two kinds of battle: Classic (16×16 charts, five ships, 90-second turns) and Blitz (10×10 charts, four ships, 30-second turns, over in a few minutes)
- Three ways to find a rival: "The machine" for a battle against the computer (the first one is guided), "Online match" to be paired with any captain at sea, or "Create a room" and share the 4-letter code with a friend
- Between strangers, messages are limited to a set of stock phrases, so there is no free chat to moderate; if a rival leaves the battle, the other captain can claim the victory
- Optional captain accounts keep a log of every battle; English and Spanish
- HTML5 (three.js + TypeScript). Online play runs on the game's own backend (Firebase), so it would suit hosting in an iframe

Use of generative AI, as you ask: the ships are built in Blender by a script written for the game, with no 3D generator involved. The card art, the commanders' portraits, the interface pictures and a few small 3D props (the treasure chest, the covenant seal and the gull) were generated with Meshy on a paid plan that allows commercial use, and then edited by hand. The code was written with the help of Claude (Anthropic). Everything is listed in the credits: https://the-sunken-covenant.web.app/credits.html

I'd be glad to hear which kind of support you would consider (branding and links, timed site exclusivity, or something else) and to see your standard terms. Two things I'd like to understand early: whether your branding could apply only to the version published on Armor Games, and how long a licence or exclusivity period usually lasts.

No pet photos yet, I'm afraid, but there is a Kraken.

Thank you for your time,

${SIGNATURE}`,
  },
  portalsdk: {
    rev: 3,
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
    rev: 3,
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
