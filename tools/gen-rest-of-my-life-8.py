#!/usr/bin/env python3
"""rest-of-my-life-8: tools pillar in the photo look (_tools_photo).

  hook      "5 apps i will use / for the rest of my life", from the approved pool, word for word.
  theme     planning -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    Gemini, Notion, Figma, Zapier. One LLM.
            Every point is copied word for word from an approved post:
              Gemini: keep-five-11
              Notion: pay-for-twelve-8
              Figma: rest-of-my-life-4
              Zapier: work-by-noon-13
  ARCO      angle drawn once with next_arco_angle('planning') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-rest-of-my-life-8.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='rest-of-my-life-8',
    hook=['5 apps i will use', 'for the rest of my life'],
    theme='planning',
    bgs=['bg-h30.jpg', 'bg-h39.jpg', 'bg-h46.jpg', 'bg-h24.jpg', 'bg-h88.jpg', 'bg-h01.jpg'],
    arco=['I manage all my tasks here and plan', 'the day in 30 seconds.', '', 'Focus mode puts every distraction', 'away.', '', 'My holy grail.'],
    tools=[
        ('Gemini',
         ['Gemini holds a long document in context and answers against the whole of it.',
          'You stop chopping a report into pieces small enough to paste.']),
        ('Notion',
         ['A Notion database is the wiki and the task tracker looking at the same rows.',
          'One subscription covers what a docs tool and a project tool were splitting.']),
        ('Figma',
         ['Figma auto layout resizes a frame to fit whatever ends up inside it.',
          'The file still works after the brand, the copy and the team have all changed.']),
        ('Zapier',
         ['Zapier moves the record between two apps the moment it changes in the first.',
          'Nobody opens a spreadsheet at nine to copy yesterday into today.']),
    ],
)
