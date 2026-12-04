#!/usr/bin/env python3
"""students-sleeping-on-2: tools pillar in the photo look (_tools_photo).

  hook      "5 apps students / are sleeping on", from the approved pool, word for word.
  theme     study -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    Gemini, Notion, ElevenLabs, Canva. One LLM.
            Every point is copied word for word from an approved post:
              Gemini: wish-i-knew-at-17-13
              Notion: wish-i-knew-at-17-10
              ElevenLabs: study-apps
              Canva: wish-i-knew-at-17-10
  ARCO      angle drawn once with next_arco_angle('study') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-students-sleeping-on-2.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='students-sleeping-on-2',
    hook=['5 apps students', 'are sleeping on'],
    theme='study',
    bgs=['bg-h14.jpg', 'bg-h20.jpg', 'bg-h52.jpg', 'bg-h04.jpg', 'bg-h31.jpg', 'bg-n01.jpg'],
    arco=['I start a session and every app on', 'the list locks itself.', '', 'Four hours later the phone has not', 'been picked up once.', '', 'My holy grail.'],
    tools=[
        ('Gemini',
         ['Upload your notes to Gemini and Audio Overview turns them into a podcast with two hosts.',
          'Revision happens on the bus with headphones in, not only at a desk.']),
        ('Notion',
         ['Sign up for Notion with a school email and the Plus plan is free.',
          'Unlimited uploads and 30 days of page history cost nothing while you are a student.']),
        ('ElevenLabs',
         ['ElevenReader reads any PDF or article aloud on your phone.',
          'The reading for class gets done on the walk there.']),
        ('Canva',
         ['Canva Live lets the room send questions from their phones while you present.',
          'The Q&A after your class presentation is a list on screen, not silence.']),
    ],
)
