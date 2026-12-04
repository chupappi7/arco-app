#!/usr/bin/env python3
"""wish-i-knew-at-17-16: tools pillar in the photo look (_tools_photo).

  hook      "5 apps i wish someone / showed me at 17", from the approved pool, word for word.
  theme     study -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    Claude, Figma, Make, Airtable. One LLM.
            Every point is copied word for word from an approved post:
              Claude: students-sleeping-on
              Figma: students-sleeping-on
              Make: students-sleeping-on
              Airtable: ten-x-12
  ARCO      angle drawn once with next_arco_angle('study') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-wish-i-knew-at-17-16.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='wish-i-knew-at-17-16',
    hook=['5 apps i wish someone', 'showed me at 17'],
    theme='study',
    bgs=['bg-h56.jpg', 'bg-n05.jpg', 'bg-h49.jpg', 'bg-h04.jpg', 'bg-h36.jpg', 'bg-n06.jpg'],
    arco=['I start a session and every app on', 'the list locks itself.', '', 'Four hours later the phone has not', 'been picked up once.', '', 'My holy grail.'],
    tools=[
        ('Claude',
         ['A Claude artifact turns one prompt into a small working app, like a quiz you can share by link.',
          'The study group gets an interactive quiz from one message.']),
        ('Figma',
         ['Figma Sites publishes a design as a live website.',
          'Your portfolio is online before applications open.']),
        ('Make',
         ['The Make free plan runs 1,000 operations a month.',
          'Learning automation costs nothing while you are still learning it.']),
        ('Airtable',
         ['Airtable Omni builds a whole base from a sentence, tables and fields included.',
          'The tracker for your side project exists before you would have named a column.']),
    ],
)
