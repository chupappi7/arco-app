#!/usr/bin/env python3
"""rest-of-my-life-9: tools pillar in the photo look (_tools_photo).

  hook      "5 apps i will use / for the rest of my life", from the approved pool, word for word.
  theme     planning -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    ChatGPT, Raycast, Granola, Superwhisper. One LLM.
            Every point is copied word for word from an approved post:
              ChatGPT: look-organized
              Raycast: 4x-productivity-15
              Granola: look-organized
              Superwhisper: ten-x-16
  ARCO      angle drawn once with next_arco_angle('planning') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-rest-of-my-life-9.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='rest-of-my-life-9',
    hook=['5 apps i will use', 'for the rest of my life'],
    theme='planning',
    bgs=['bg-h53.jpg', 'bg-h45.jpg', 'bg-h19.jpg', 'bg-h29.jpg', 'bg-h34.jpg', 'bg-h51.jpg'],
    arco=['Tasks without a time wait in Anytime', 'until the day has room for them.', '', 'Focus mode blocks the apps I chose', 'for exactly that block.', '', 'My holy grail.'],
    tools=[
        ('ChatGPT',
         ['ChatGPT memory keeps your preferences and projects from one chat to the next.',
          'You stop explaining your situation every time you ask.']),
        ('Raycast',
         ['Raycast clipboard history searches everything you copied, weeks back.',
          'The link you lost on tuesday costs two keystrokes instead of twenty minutes.']),
        ('Granola',
         ['Ask Granola what was agreed and it answers across every meeting in a folder.',
          'Nobody has to remember who promised what.']),
        ('Superwhisper',
         ['A vocabulary list teaches it the names and terms you actually use.',
          'Dictated text comes back spelled right with no correction pass.']),
    ],
)
