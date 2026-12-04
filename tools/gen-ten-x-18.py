#!/usr/bin/env python3
"""ten-x-18: tools pillar in the photo look (_tools_photo).

  hook      "how i 10x'd / my productivity", from the approved pool, word for word.
  theme     focus -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    Gemini, CleanShot X, Zapier, Photoroom. One LLM.
            Every point is copied word for word from an approved post:
              Gemini: 4x-productivity-16
              CleanShot X: 4x-productivity-15
              Zapier: feel-like-cheating
              Photoroom: feel-like-cheating
  ARCO      angle drawn once with next_arco_angle('focus') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-ten-x-18.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='ten-x-18',
    hook=["how i 10x'd", 'my productivity'],
    theme='focus',
    bgs=['bg-h42.jpg', 'bg-h22.jpg', 'bg-h31.jpg', 'bg-n01.jpg', 'bg-h52.jpg', 'bg-h05.jpg'],
    arco=['The block I am in sits on the Lock', 'Screen with the time left running.', '', 'I pick the phone up and it tells me', 'to get back to work.', '', 'My holy grail.'],
    tools=[
        ('Gemini',
         ['Gemini in Gmail summarises a long thread in a card at the top of it.',
          'Catching up on a thread takes a glance instead of ten minutes.']),
        ('CleanShot X',
         ['CleanShot X pins a screenshot so it floats above every other window.',
          'You copy from it without the window switching that eats half an afternoon.']),
        ('Zapier',
         ['Describe an automation in one sentence and Zapier Copilot builds the zap.',
          'An hour of setup turns into a line of plain words.']),
        ('Photoroom',
         ['Photoroom batch mode edits fifty photos at once with the same background.',
          'A whole set of shots is done in the time one used to take.']),
    ],
)
