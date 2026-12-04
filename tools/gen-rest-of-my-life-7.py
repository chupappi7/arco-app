#!/usr/bin/env python3
"""rest-of-my-life-7: tools pillar in the photo look (_tools_photo).

  hook      "5 apps i will use / for the rest of my life", from the approved pool, word for word.
  theme     planning -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    Claude, Obsidian, Raycast, Endel. One LLM.
            Every point is copied word for word from an approved post:
              Claude: ten-x-16
              Obsidian: rest-of-my-life-4
              Raycast: best-for-last-8
              Endel: home-screen-five-2
  ARCO      angle drawn once with next_arco_angle('planning') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-rest-of-my-life-7.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='rest-of-my-life-7',
    hook=['5 apps i will use', 'for the rest of my life'],
    theme='planning',
    bgs=['bg-h01.jpg', 'bg-n04.jpg', 'bg-h38.jpg', 'bg-n05.jpg', 'bg-h02.jpg', 'bg-h49.jpg'],
    arco=['Habits take a real slot on the day,', 'the same as any task.', '', 'Mine lasted past the first month', 'because the day made room for it.', '', 'That is why they finally stuck.'],
    tools=[
        ('Claude',
         ['Claude Research searches the web and your Google Drive together and cites both.',
          'The answer comes from your own docs and the web in one pass.']),
        ('Obsidian',
         ['Obsidian stores every note as a plain markdown file in a folder you own.',
          'The notes open in anything, so the company going away costs you nothing.']),
        ('Raycast',
         ['Write your own AI command once, like make this a bullet list, and give it a hotkey.',
          'It then runs on the text you select in whatever app is open.']),
        ('Endel',
         ['Endel reads my heart rate from the Apple Watch and shifts the sound with it.',
          'Starting to focus is one tap and the sound does the settling in.']),
    ],
)
