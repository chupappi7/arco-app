#!/usr/bin/env python3
"""home-screen-five-3: tools pillar in the photo look (_tools_photo).

  hook      "the 5 apps on my home screen / everything else is in a folder", from the approved pool, word for word.
  theme     focus -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    ChatGPT, Granola, CapCut, ElevenLabs. One LLM.
            Every point is copied word for word from an approved post:
              ChatGPT: type-less-4
              Granola: 4x-productivity-13
              CapCut: wish-i-knew-at-17-11
              ElevenLabs: study-apps
  ARCO      angle drawn once with next_arco_angle('focus') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-home-screen-five-3.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='home-screen-five-3',
    hook=['the 5 apps on my home screen', 'everything else is in a folder'],
    theme='focus',
    bgs=['bg-h17.jpg', 'bg-n03.jpg', 'bg-h35.jpg', 'bg-h51.jpg', 'bg-h29.jpg', 'bg-h34.jpg'],
    arco=['Focus mode puts every distracting', 'app away for the whole session.', '', 'An hour of work is an hour now, not', 'forty minutes and a scroll.', '', 'I get the time back.'],
    tools=[
        ('ChatGPT',
         ['Tap the mic in the ChatGPT message box and it types out what you say with the punctuation in.',
          'A long prompt takes as long as it takes to say, not to type.']),
        ('Granola',
         ['The Granola iPhone app takes notes on a meeting with no laptop open.',
          'A coffee chat ends as written notes and next steps on your phone.']),
        ('CapCut',
         ['CapCut cuts, captions and exports a vertical video entirely on the phone.',
          'You can learn to edit without owning a computer that can run an editor.']),
        ('ElevenLabs',
         ['ElevenReader reads any PDF or article aloud on your phone.',
          'The reading for class gets done on the walk there.']),
    ],
)
