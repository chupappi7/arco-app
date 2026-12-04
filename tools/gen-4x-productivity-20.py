#!/usr/bin/env python3
"""4x-productivity-20: tools pillar in the photo look (_tools_photo).

  hook      "the tools i used to / 4x my productivity", from the approved pool, word for word.
  theme     planning -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    Claude, Linear, Descript, Make. One LLM.
            Every point is copied word for word from an approved post:
              Claude: work-by-noon-11
              Linear: work-by-noon-12
              Descript: work-by-noon-10
              Make: work-by-noon-15
  ARCO      angle drawn once with next_arco_angle('planning') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-4x-productivity-20.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='4x-productivity-20',
    hook=['the tools i used to', '4x my productivity'],
    theme='planning',
    bgs=['bg-h40.jpg', 'bg-h02.jpg', 'bg-n04.jpg', 'bg-h38.jpg', 'bg-n05.jpg', 'bg-h49.jpg'],
    arco=['Every task I have is in here and the', 'day gets planned in 30 seconds.', '', 'Focus mode puts every distraction', 'away while I work.', '', 'My holy grail.'],
    tools=[
        ('Claude',
         ['Claude in Chrome reads the tab you are on and clicks through the page for you.',
          'A full inbox gets archived and labelled while you make coffee.']),
        ('Linear',
         ['A Linear recurring issue creates itself on the schedule you set.',
          'The Monday checks are on the list before you open the app.']),
        ('Descript',
         ['Underlord takes an edit in plain words, like cut this into a 60 second clip.',
          'The cut lands on the timeline ready to check, not built by hand.']),
        ('Make',
         ['A Make scenario reads new email and files every attachment into the right folder.',
          'The inbox chores are finished before you sit down.']),
    ],
)
