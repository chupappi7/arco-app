#!/usr/bin/env python3
"""students-sleeping-on-3: tools pillar in the photo look (_tools_photo).

  hook      "5 apps students / are sleeping on", from the approved pool, word for word.
  theme     study -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    ChatGPT, Obsidian, Loom, Figma. One LLM.
            Every point is copied word for word from an approved post:
              ChatGPT: study-apps
              Obsidian: wish-i-knew-at-17-13
              Loom: study-apps
              Figma: wish-i-knew-at-17-11
  ARCO      angle drawn once with next_arco_angle('study') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-students-sleeping-on-3.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='students-sleeping-on-3',
    hook=['5 apps students', 'are sleeping on'],
    theme='study',
    bgs=['bg-h41.jpg', 'bg-h11.jpg', 'bg-h36.jpg', 'bg-n06.jpg', 'bg-h50.jpg', 'bg-h04.jpg'],
    arco=['I put the study block in and the', 'distracting apps close with it.', '', 'The session ends when the timer', 'does, not when I give in.', '', 'My holy grail.'],
    tools=[
        ('ChatGPT',
         ['ChatGPT study mode asks you questions instead of giving you the answer.',
          'You find out what you don’t know before the exam does.']),
        ('Obsidian',
         ['Obsidian Canvas lays your notes out as cards you connect on one board.',
          'A whole topic fits on one screen and the gaps between ideas show.']),
        ('Loom',
         ['Loom lets you draw on the screen while you record.',
          'Explaining a problem to the study group takes one short video.']),
        ('Figma',
         ['Figma is free for one person and every real design file opens in the browser.',
          'You learn by taking apart work that shipped, not by reading about it.']),
    ],
)
