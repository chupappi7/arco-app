#!/usr/bin/env python3
"""4x-productivity-19: tools pillar in the photo look (_tools_photo).

  hook      "the tools i used to / 4x my productivity", from the approved pool, word for word.
  theme     planning -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    ChatGPT, Notion, CleanShot X, Loom. One LLM.
            Every point is copied word for word from an approved post:
              ChatGPT: work-by-noon-15
              Notion: pay-double-3
              CleanShot X: keep-five-11
              Loom: type-less-4
  ARCO      angle drawn once with next_arco_angle('planning') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-4x-productivity-19.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='4x-productivity-19',
    hook=['the tools i used to', '4x my productivity'],
    theme='planning',
    bgs=['bg-h12.jpg', 'bg-h22.jpg', 'bg-h36.jpg', 'bg-h11.jpg', 'bg-n06.jpg', 'bg-h50.jpg'],
    arco=['Tasks with no time wait in Anytime', 'instead of crowding today.', '', 'Today holds only what I gave an', 'hour to, so I actually finish it.', '', 'The list stopped lying to me.'],
    tools=[
        ('ChatGPT',
         ['A ChatGPT task runs a prompt at the time you set and sends you the answer.',
          'The morning brief is waiting before you open a single app.']),
        ('Notion',
         ['A Notion button runs several steps in one click, like adding a page and filling its fields.',
          'A weekly review that took ten clicks now starts with one.']),
        ('CleanShot X',
         ['CleanShot X takes the shot, lets you annotate it and hands back a link.',
          'The explanation that needed three messages becomes one image.']),
        ('Loom',
         ['Loom writes the title, the summary and the chapters of a recording when you stop.',
          'The video goes out with its write up done and nothing typed under it.']),
    ],
)
