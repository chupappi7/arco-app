#!/usr/bin/env python3
"""4x-productivity-21: tools pillar in the photo look (_tools_photo).

  hook      "the tools i used to / 4x my productivity", from the approved pool, word for word.
  theme     planning -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    Perplexity, Notion, ClickUp, Loom. One LLM.
            Every point is copied word for word from an approved post:
              Perplexity: feel-like-cheating
              Notion: work-by-noon-11
              ClickUp: best-for-last-8
              Loom: keep-five-11
  ARCO      angle drawn once with next_arco_angle('planning') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-4x-productivity-21.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='4x-productivity-21',
    hook=['the tools i used to', '4x my productivity'],
    theme='planning',
    bgs=['bg-h54.jpg', 'bg-h32.jpg', 'bg-h35.jpg', 'bg-h01.jpg', 'bg-h39.jpg', 'bg-h46.jpg'],
    arco=['The block I’m in sits on the Lock', 'Screen with the time left on it.', '', 'Picking up the phone shows the plan', 'before it shows a feed.', '', 'My holy grail.'],
    tools=[
        ('Perplexity',
         ['Perplexity Labs answers one question with a report, the charts and a spreadsheet.',
          'An afternoon of research and formatting comes back in minutes.']),
        ('Notion',
         ['Notion AI meeting notes transcribe a call straight into the page you have open.',
          'The summary and action items are in the project doc the minute the call ends.']),
        ('ClickUp',
         ['ClickUp Brain writes your stand-up from the tasks you actually moved yesterday.',
          'The update is ready in seconds, with nothing to remember.']),
        ('Loom',
         ['Loom records your screen and your voice and gives you a link when you stop.',
          'The meeting that existed to show someone a thing stops being scheduled.']),
    ],
)
