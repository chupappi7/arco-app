#!/usr/bin/env python3
"""ten-x-17: tools pillar in the photo look (_tools_photo).

  hook      "how i 10x'd / my productivity", from the approved pool, word for word.
  theme     focus -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    Perplexity, Raycast, Superwhisper, Descript. One LLM.
            Every point is copied word for word from an approved post:
              Perplexity: saved-hours-4
              Raycast: work-by-noon-11
              Superwhisper: type-less-4
              Descript: boring-part
  ARCO      angle drawn once with next_arco_angle('focus') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-ten-x-17.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='ten-x-17',
    hook=["how i 10x'd", 'my productivity'],
    theme='focus',
    bgs=['bg-h16.jpg', 'bg-h19.jpg', 'bg-h37.jpg', 'bg-h48.jpg', 'bg-h05.jpg', 'bg-h21.jpg'],
    arco=['One button starts the block and', 'locks every app on the list.', '', 'No settings and no deciding, I am', 'in and the phone is out.', '', 'One tap and I am working.'],
    tools=[
        ('Perplexity',
         ['Comet, the Perplexity browser, compares open tabs and fills in forms when you ask.',
          'The hour of tab hopping comes back finished.']),
        ('Raycast',
         ['A Raycast snippet expands a few letters into a full reply you saved once.',
          'The answer you type ten times a morning takes three keystrokes each time.']),
        ('Superwhisper',
         ['Superwhisper modes rewrite what you say as an email or a note before it lands in the app.',
          'You talk the way you think and the text comes out ready to send.']),
        ('Descript',
         ['Descript removes every um and uh from a recording in one click.',
          'The cleanup pass on a voiceover is gone.']),
    ],
)
