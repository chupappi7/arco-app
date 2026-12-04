#!/usr/bin/env python3
"""deleted-twenty-2: tools pillar in the photo look (_tools_photo).

  hook      "i deleted 20 apps / these 5 took over", from the approved pool, word for word.
  theme     planning -- hook_pool.json binds it.
  why       batch of 2026-12-04 (Thinh: "what works, create more like that").
            The 5-apps photo listicles were the only format with 1k+ outings
            since 1 Nov; this hook is one of the winners.
  roster    Perplexity, Notion, Canva, Airtable. One LLM.
            Every point is copied word for word from an approved post:
              Perplexity: pay-for-twelve-6
              Notion: nobody-talks-2
              Canva: twelve-apps-8
              Airtable: ten-x-13
  ARCO      angle drawn once with next_arco_angle('planning') and frozen below.
  photos    hook from pick_hook_bg(); app frames least recently used, band
            luma under the cap, none from the post before.
  cta       none (tools posts end on the fifth app, Thinh 2026-11-10).

Usage: python3 tools/gen-deleted-twenty-2.py [slide numbers to redo]
"""
from _tools_photo import main

main(
    topic='deleted-twenty-2',
    hook=['i deleted 20 apps', 'these 5 took over'],
    theme='planning',
    bgs=['bg-h43.jpg', 'bg-h20.jpg', 'bg-h21.jpg', 'bg-h37.jpg', 'bg-h48.jpg', 'bg-n03.jpg'],
    arco=['Every task I have gets a time on', "the day's timeline, not a list.", '', 'Blocked Hours shuts the feeds for', 'those windows without me asking.', '', 'My holy grail.'],
    tools=[
        ('Perplexity',
         ['Perplexity Pro lets you pick which model answers, Claude, GPT or Gemini.',
          'One subscription covers what used to be three chat apps.']),
        ('Notion',
         ['Notion Calendar shows your Notion tasks next to your meetings.',
          'The plan and the meetings sit on one screen.']),
        ('Canva',
         ['Canva resizes a single design into every format a platform asks for in one click.',
          'It took over the thumbnail tool and the slide deck tool at the same time.']),
        ('Airtable',
         ['An Airtable base gives you the table, the form and the views without a schema.',
          'You skip building a CRUD screen nobody outside the team will ever see.']),
    ],
)
