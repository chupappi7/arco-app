#!/usr/bin/env python3
"""students-sleeping-on-4: tools pillar in the photo look (_tools_photo).

  hook      "5 apps students / are sleeping on", from the approved pool, word for word.
  theme     study -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    Gemini, CapCut, Notion, ClickUp. One LLM.
            Every point is copied word for word from an approved post:
              Gemini: wish-i-knew-at-17-12
              CapCut: wish-i-knew-at-17-9
              Notion: wish-i-knew-at-17-12
              ClickUp: wish-i-knew-at-17-11
  ARCO      angle drawn once with next_arco_angle('study') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-students-sleeping-on-4.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='students-sleeping-on-4',
    hook=['5 apps students', 'are sleeping on'],
    theme='study',
    bgs=['bg-h55.jpg', 'bg-h24.jpg', 'bg-h88.jpg', 'bg-h02.jpg', 'bg-n04.jpg', 'bg-h38.jpg'],
    arco=['Focus mode blocks every app on my', 'list for the whole session.', '', 'The phone stops being a decision', 'while the timer runs.', '', 'My holy grail.'],
    tools=[
        ('Gemini',
         ['Gemini Guided Learning breaks a topic into steps and checks each one before moving on.',
          'You finish the chapter able to explain it, not just holding the answer.']),
        ('CapCut',
         ['CapCut auto reframe keeps the subject centred when a wide clip goes to 9:16.',
          'One school project video fits TikTok and YouTube from a single edit.']),
        ('Notion',
         ['The Notion web clipper saves any article into a database with its link attached.',
          'Research for an essay sits in one place instead of forty open tabs.']),
        ('ClickUp',
         ['ClickUp holds every assignment with its due date in one list you can sort.',
          'The deadline I missed because it lived on a different app would not have.']),
    ],
)
