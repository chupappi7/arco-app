#!/usr/bin/env python3
"""work-by-noon-17: tools pillar in the photo look (_tools_photo).

  hook      "the tools i use to do / a full day of work by noon", from the approved pool, word for word.
  theme     planning -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    Gemini, Superwhisper, Zapier, Linear. One LLM.
            Every point is copied word for word from an approved post:
              Gemini: nobody-talks-2
              Superwhisper: nobody-talks
              Zapier: nobody-talks-2
              Linear: open-first
  ARCO      angle drawn once with next_arco_angle('planning') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-work-by-noon-17.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='work-by-noon-17',
    hook=['the tools i use to do', 'a full day of work by noon'],
    theme='planning',
    bgs=['bg-h57.jpg', 'bg-h11.jpg', 'bg-h50.jpg', 'bg-h05.jpg', 'bg-h31.jpg', 'bg-n01.jpg'],
    arco=['One app holds the plan and the', 'block that protects it.', '', 'Tasks get a time on the timeline and', 'Focus mode shuts the apps for it.', '', 'My holy grail.'],
    tools=[
        ('Gemini',
         ['Gemini Deep Research reads hundreds of sites and writes a report with the sources cited.',
          'The research runs while you do the first block of the day.']),
        ('Superwhisper',
         ['Superwhisper turns speech into text on device, straight into whatever app has focus.',
          'The first draft of anything happens at talking speed instead of typing speed.']),
        ('Zapier',
         ['The Zapier Chrome extension runs a zap on the page you are looking at.',
          'Saving a lead from a profile is one click, not a copy and paste.']),
        ('Linear',
         ['My Issues in Linear collects everything assigned to you across every team.',
          'The first look of the day is one list, not five projects.']),
    ],
)
