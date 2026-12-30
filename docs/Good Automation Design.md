TODO:
- [x] Research Zernio's capabilities for posting and analytics.
- [ ] Deliver V0 design plan by EOW.
- [ ] Conduct daily stand-up checks via WhatsApp GC.
- [ ] Review other "C1–C11" agents and provide feedback on their value and potential issues.
### What are Good Automation Design Habits?

Good automations are reliable, maintainable, predictable and require as little human intervention as possible. An automation should not require constant debugging periodically. It should run smoothly until we need an update to how the output is presented or what input is collected.

The anatomy of a well-designed automation is something that I knew from experience:

```
Trigger
	↓
Input collection
	↓
Validation
	↓
Processing
	↓
Approval
	↓
Execution
 ↓      ↓
Pass   Fail
```

Something to always keep in mind of are edge cases. Edge cases are really tricky to find out as well, so make sure you triple check that you did not leave any edge cases unturned. Also, you will need a fallback when the automated process fails.

API limits also can cause an issue when an automation is midway through. So, make sure to restart the process completely, when you restart the automation.
### V0: Design of Posting Automation

These would be designs of the automation that would help the client post content online autonomously through a Google Drive. These are a few different options we could go depending on simplicity, context and use-cases.
##### Design 1: Centralized Design

```
            CONTENT INGESTION
          (Drive / Upload Portal)
                     |
                     v
            CONTENT VALIDATION
                     |
                     v
              MEDIA ROUTER
              /          \
          Video        Image/Text
            |              |
            v              |
      Audio Extraction     |
            |              |
            v              |
       Transcription       |
            |              |
            +------+-------+
                   |
                   v
          Content Understanding
                   |
                   v
           Caption Generation
                   |
                   v
          Brand Guidelines Check
                   |
                   v
              Zernio API
                   |
       +-----------+-----------+
       |           |           |
   Instagram     TikTok     YouTube
       |           |           |
       +-----------+-----------+
                   |
                   v
           Publication Logging
```

##### Design 2: Human-in-the-Loop

```
            CONTENT SUBMISSION
                     |
                     v
             Content Validation
                     |
                     v
           Content Understanding
          /          |          \
       Audio       Visual      Metadata
     Extraction   Analysis     Analysis
          |          |          |
    Transcription    |          |
          |          |          |
          +----------+----------+
                     |
                     v
          Platform-Specific Drafts
                     |
                     v
           Brand Compliance Check
                     |
                     v
              Review Queue
                     |
                     v
           Marketing Team Review
                     |
            +--------+--------+
            |                 |
         Approved          Rejected
            |                 |
            |                 v
            |          Revision Request
            |                 |
            |                 v
            |          Caption Generation
            |                 |
            |          Return to Review
            v
       Content Scheduling
            |
            v
         Zernio API
            |
            v
     Social Media Platforms
            |
            v
       Publication Audit
```

##### Design 3: Social-Specific Toning

```
                  CONTENT INGESTION
                (Drive / Portal / API)
                          |
                          v
                   Content Validation
                          |
                          v
                  Content Processing
                 /        |        \
              Audio     Visual    Metadata
                |         |          |
           Extraction   Analysis   Analysis
                |
          Transcription
                |         |          |
                +---------+----------+
                          |
                          v
                 Unified Content Context
                          |
                          v
                   Platform Router
                          |
     +----------+---------+---------+----------+
     |          |         |         |          |
 Instagram    TikTok   LinkedIn   YouTube      X
     |          |         |         |          |
 Lifestyle   Casual   Corporate  Educational  Direct
 Emotional   Humorous Analytical Informative  Concise
 Visual      Trendy   Professional Searchable Timely
     |          |         |         |          |
     v          v         v         v          v
 Dedicated  Dedicated  Dedicated Dedicated  Dedicated
  Prompt     Prompt     Prompt    Prompt     Prompt
     |          |         |         |          |
     +----------+---------+---------+----------+
                          |
                          v
                 Brand Compliance Check
                          |
                          v
                   Approval Dashboard
                          |
                          v
                      Zernio API
                          |
                          v
                 Scheduled Distribution
```

