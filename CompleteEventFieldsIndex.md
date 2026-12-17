# Complete Event Fields Index

## Overview
This document provides an exhaustive, alphabetical catalog of all **101 unique active fields** supported by the USGA Event Registration Form Generator (`setupFieldDictionary` in `Code.gs`; legacy `Birth year` has been retired from all templates). Each entry outlines its Category, Input Type, Default Required status, and special automation logic.

---

## Master Fields Alphabetical Index

| # | Field Name | Category | Input Type | Required | Options / Special Validation |
|---|---|---|---|:---:|---|
| 1 | **Additional Comments** | Releases & Feedback | Paragraph | No | General open-ended comments or questions from registrant. |
| 2 | **Age** | Personal & Contact Info | Short Answer Text | Yes | Validated as integer between 1 and 99; auto-injected for youth events. |
| 3 | **Age Group** | Personal & Contact Info | Radio | Yes | `J2`, `College`, `Post-College and Above`, `Other` (for Regional Youth Fellowship; maps to `Logistics` & `Summary Dashboard`). |
| 4 | **Are you able and willing to help as a driver?** | Other Travel Logistics | Radio | No | `Yes, and I am at least 25 years old.`, `Yes, but I am under 25 years old.`, `No, I am not able to.` |
| 5 | **Are you in: College/Working** | Event-Specific Participation | Checkboxes | Yes | `College`, `Working`, `Other` |
| 6 | **Arrival Airline** | Arrival Flight Details | Short Answer Text | Yes | Inbound flight airline name or IATA code. |
| 7 | **Arrival Carrier** | Arrival Train/Bus Details | Short Answer Text | Yes | Transit operator (e.g., Amtrak, Greyhound, Megabus). |
| 8 | **Arrival City/Airport** | Arrival Flight Details | Short Answer Text | Yes | Pre-populated with mapped host church airports. |
| 9 | **Arrival Date** | Arrival Arrangements | Date | Yes | Standard calendar date picker. |
| 10 | **Arrival Details** | Arrival Arrangements | Multiple choice | Yes | Branching options: Car, Flight, Train/Bus, No pickup needed. |
| 11 | **Arrival Flight Number** | Arrival Flight Details | Short Answer Text | Yes | Inbound flight number. |
| 12 | **Arrival Time** | Arrival Arrangements | Time | Yes | Estimated time of arrival. |
| 13 | **Arrival Train/Bus Number** | Arrival Train/Bus Details | Short Answer Text | Yes | Train route number or bus schedule identifier. |
| 14 | **Arrival Train/Bus Station** | Arrival Train/Bus Details | Short Answer Text | Yes | Inbound arrival terminal or station name. |
| 15 | **Attendance commitment** | Event-Specific Participation | Radio | Yes | `Full time`, `Part time` |
| 16 | **Class to attend** | Personal & Contact Info | Radio | Yes | `E2 (Grades 4 to 6)`, `J1 (Grades 7 to 9)`, `J2 (Grades 10 to 12)`; filtered dynamically by sidebar for SSC. |
| 17 | **Class A/B preference** | Event-Specific Participation | Radio | Yes | `Class A`, `Class B` |
| 18 | **Completed ___ years of NATS** | Event-Specific Participation | Dropdown | Yes | `0`, `1`, `2`, `3`, `4+` |
| 19 | **Current/future role in youth ministry** | Event-Specific Participation | Checkboxes | Yes | `Religious Education Teacher`, `Youth Coordinator`, `Counselor`, `Other` |
| 20 | **Dates I will attend** | Event-Specific Participation | Checkboxes | Yes | `Sunday` through `Saturday` (dynamically scoped to midnight-normalized event dates when `startDate`/`endDate` are provided). |
| 21 | **Departing City/Airport** | Arrival Flight Details | Short Answer Text | Yes | Origin airport code or city name. |
| 22 | **Departure Airline** | Departure Flight Details | Short Answer Text | Yes | Outbound flight airline name. |
| 23 | **Departure Carrier** | Departure Train/Bus Details | Short Answer Text | Yes | Transit operator for departure. |
| 24 | **Departure City/Airport** | Departure Flight Details | Short Answer Text | Yes | Pre-populated with mapped host church airports. |
| 25 | **Departure Date** | Departure Arrangements | Date | Yes | Standard calendar date picker. |
| 26 | **Departure Details** | Departure Arrangements | Multiple choice | Yes | Branching options: Car, Flight, Train/Bus, No dropoff needed. |
| 27 | **Departure Flight Number** | Departure Flight Details | Short Answer Text | Yes | Outbound flight number. |
| 28 | **Departure Time** | Departure Arrangements | Time | Yes | Scheduled departure time. |
| 29 | **Departure Train/Bus Number** | Departure Train/Bus Details | Short Answer Text | Yes | Outbound train route or bus number. |
| 30 | **Departure Train/Bus Station** | Departure Train/Bus Details | Short Answer Text | Yes | Outbound station or departure depot. |
| 31 | **Destination City/Airport** | Departure Flight Details | Short Answer Text | Yes | Final travel destination. |
| 32 | **Do you need childcare?** | Event-Specific Participation | Radio | Yes | `Yes`, `No` (Branches to Childcare Information section if Yes). |
| 33 | **Do you need someone to interpret for you in class?** | Event-Specific Participation | Radio | No | `Yes`, `No` |
| 34 | **Dress Code Agreement** | Event-Specific Participation | Radio | Yes | `Yes, I agree` (with conservative attire policy preamble). |
| 35 | **Email** | Personal & Contact Info | Short Answer Text | Yes | Primary email recipient for confirmation receipts and edit links. |
| 36 | **Emergency Contact Evening Phone** | Personal & Contact Info | Short Answer Text | No | Secondary contact number; auto-purged on minor events. |
| 37 | **Emergency Contact Person** | Personal & Contact Info | Short Answer Text | Yes | Full legal name of emergency contact. |
| 38 | **Emergency Contact Phone** | Personal & Contact Info | Short Answer Text | Yes | Primary phone number for emergency contact. |
| 39 | **Emergency Contact Relationship** | Personal & Contact Info | Short Answer Text | Yes | Relationship to participant (Parent, Spouse, Sibling, etc.). |
| 40 | **Explain your choices / Essay** | Event-Specific Participation | Paragraph | Yes | Detailed personal statement or elective reasoning. |
| 41 | **First Name** | Personal & Contact Info | Short Answer Text | Yes | Participant legal first name; part of composite matching key. |
| 42 | **Food/Medicine Restrictions** | Lodging & Accommodation | Paragraph | No | Allergies, chronic conditions, or dietary restrictions. |
| 43 | **Gender** | Personal & Contact Info | Radio | Yes | `Male`, `Female` (Prefix matched in Summary Dashboard). |
| 44 | **General Media Release Consent** | Releases & Feedback | Radio | Yes | `Yes, I consent.` / Opt-out statement. Locked. |
| 45 | **Grade (As of September)** | Personal & Contact Info | Short Answer Text | Yes | School grade for student placement. |
| 46 | **Have you led Bible study before?** | Event-Specific Participation | Radio | No | `Yes`, `No` |
| 47 | **I am a baptized member of the True Jesus Church** | Personal & Contact Info | Radio | Yes | `Yes`, `No` |
| 48 | **I am familiar with Zoom** | Event-Specific Participation | Radio | Yes | `Yes`, `No` |
| 49 | **I can help with Zoom holy work** | Event-Specific Participation | Checkboxes | No | `Host`, `Co-Host`, `Translation` |
| 50 | **I have received the Holy Spirit** | Personal & Contact Info | Radio | Yes | `Yes`, `No` |
| 51 | **I need lodging after the event** | Lodging & Accommodation | Radio | Yes | `Yes`, `No` (Calculates exact target date context). |
| 52 | **I need lodging before the event** | Lodging & Accommodation | Radio | Yes | `Yes`, `No` (Calculates exact target date context). |
| 53 | **I will arrange my own ride (additional notes)** | Other Travel Logistics | Paragraph | No | Custom logistics notes for coordinators. |
| 54 | **I will attend...** | Event-Specific Participation | Dropdown | Yes | `In Person`, `Online`, `Attendance tentatively unsure` |
| 55 | **I will be staying at the hosting church.** | Lodging & Accommodation | Radio | Yes | `Yes`, `No` (Prefix matched as `Yes*` / `No*` in dashboard). |
| 56 | **I would like to attend Zoom training** | Event-Specific Participation | Radio | No | `Yes`, `No` |
| 57 | **I'm a (Delegate/Observer)** | Event-Specific Participation | Dropdown | Yes | `Delegate`, `Observer` |
| 58 | **If your need for lodging is not related to an event at the host church** | Lodging & Accommodation | Paragraph | No | Explanatory field for outside lodging requests. |
| 59 | **Indicate any relevant skills you may have** | Event-Specific Participation | Paragraph | No | Open-ended servitude skills (media, cooking, music). |
| 60 | **Information of accompanying family member** | Lodging & Accommodation | Paragraph | No | Accompanying spouse or child details. |
| 61 | **Interpretation Language** | Event-Specific Participation | Dropdown | No | 23 supported world languages. |
| 62 | **Is this your first time attending?** | Event-Specific Participation | Radio | Yes | `Yes`, `No` |
| 63 | **Last Name** | Personal & Contact Info | Short Answer Text | Yes | Participant legal last name; part of composite matching key. |
| 64 | **List instrument you will bring** | Event-Specific Participation | Short Answer Text | No | Musical instrument for camp orchestra/worship. |
| 65 | **Local Church** | Personal & Contact Info | Short Answer Text | Yes | Home church affiliation (renders dynamically as regional Radio + `Other:` from `Airport Mapping` when Region is set). |
| 66 | **Lodging Arrangement 住宿安排** | Lodging & Accommodation | Radio | Yes | `Lodging at host church / 主辦教會安排住宿`, `Self-arranged lodging & transit / 自行安排住行` (Standard for NCC & Ministers Workshop). |
| 67 | **Meals Needed** | Event-Specific Participation | Checkboxes | Yes | `Friday Dinner`, `Saturday Breakfast`, `Saturday Lunch`, `Saturday Dinner`, `Sunday Breakfast`, `Sunday Lunch`, `I do not need any meals` (dynamically scoped to event dates/times when provided). |
| 68 | **Medical Consent and Liability Release Consent** | Releases & Feedback | Radio | Yes | Strict legal release; "No" triggers auto-rejection. |
| 69 | **Minor's Email (at least 13 years of age)** | Personal & Contact Info | Short Answer Text | No | Direct youth contact; excluded from receipts. |
| 70 | **My current age group** | Personal & Contact Info | Radio | Yes | `12-14`, `15-18`, `19-25`, `26-35`, `36-50`, `51+` |
| 71 | **My language preference** | Personal & Contact Info | Checkboxes | Yes | 23 languages (multi-select). |
| 72 | **My train/bus information** | Other Travel Logistics | Paragraph | No | Auxiliary route/schedule notes. |
| 73 | **Name of Parent/Guardian (if Participant is under 18)** | Personal & Contact Info | Short Answer Text | Yes | Required on youth forms; includes N/A instruction. |
| 74 | **Other Name / Chinese Name** | Personal & Contact Info | Short Answer Text | No | Optional alias or Chinese legal name. |
| 75 | **Other Special Needs/Accommodations (e.g., mobility assistance)** | Lodging & Accommodation | Paragraph | No | Physical accommodations, handicap accessibility, etc. |
| 76 | **Participant can help with the following** | Event-Specific Participation | Checkboxes | No | `Audio/Visual`, `Cleaning`, `Cooking`, `Hymn Leading`, `Interpretation`, `Pianist`, `Testimony`, `Other` |
| 77 | **Phone** | Personal & Contact Info | Short Answer Text | Yes | Participant mobile phone. |
| 78 | **Please list the ages of your child(ren)** | Event-Specific Participation | Short Answer Text | No | Ages of children requiring childcare. |
| 79 | **Primary Language** | Personal & Contact Info | Radio | Yes | 23 languages. |
| 80 | **Project/Elective selection** | Event-Specific Participation | Checkboxes | Yes | `Elective A`, `Elective B`, `Elective C` |
| 81 | **Return Trip Availability** | Other Travel Logistics | Radio | No | `I need to be back by 8pm.`, `I can be back by 10pm.`, `Other` |
| 82 | **Second project choice** | Event-Specific Participation | Radio | No | Alternate workshop preference. |
| 83 | **Secondary Language** | Personal & Contact Info | Dropdown | No | `None` + 23 languages. |
| 84 | **Share a testimony** | Event-Specific Participation | Radio | No | `Yes`, `No` |
| 85 | **Share an experience in servitude** | Event-Specific Participation | Paragraph | No | Reflection on past ministry. |
| 86 | **Signature by Participant/Authorized Signatory** | Releases & Feedback | Short Answer Text | Yes | Electronic legal signature. |
| 87 | **Sleep Preferences & Habits (select all that apply)** | Lodging & Accommodation | Checkboxes | No | `Light sleeper (sensitive to noise/light)`, `Heavy sleeper`, `Early riser`, `Late sleeper`, `Snorer`. Multi-select. |
| 88 | **Sleeping Bag/Pillow** | Lodging & Accommodation | Radio | No | `I will bring my own.`, `I need to borrow from the hosting church.` |
| 89 | **Specify exact dates of arrival/departure for lodging** | Lodging & Accommodation | Paragraph | No | Custom lodging dates. |
| 90 | **T-shirt size** | Event-Specific Participation | Radio | Yes | `XS`, `S`, `M`, `L`, `XL`, `XXL` |
| 91 | **The individuals will be arriving on the same flight** | Arrival Flight Details | Paragraph | No | Group flight coordination notes. |
| 92 | **The individuals will be departing on the same flight** | Departure Flight Details | Paragraph | No | Group flight coordination notes. |
| 93 | **Voice part(s)** | Event-Specific Participation | Checkboxes | No | `Soprano`, `Alto`, `Tenor`, `Bass` |
| 94 | **What fellowship are you representing?** | Event-Specific Participation | Short Answer Text | Yes | Local church youth fellowship/group name. |
| 95 | **What is your current work status?** | Event-Specific Participation | Checkboxes | Yes | `Full-time`, `Part-time`, `Self-employed`, `Unemployed`, `Student` |
| 96 | **What year are you in college?** | Event-Specific Participation | Dropdown | Yes | `Freshman`, `Sophomore`, `Junior`, `Senior`, `Graduate Student`, `Other` |
| 97 | **When is the EARLIEST you can depart for the event?** | Other Travel Logistics | Radio | No | `11am`–`4pm` (30-min increments) + `Other`; injects event start date context when available. |
| 98 | **Which class(es) do you currently teach?** | Event-Specific Participation | Checkboxes | Yes | `Kindergarten`, `Elementary 1`, `Elementary 2`, `Junior 1`, `Junior 2`, `Senior` (Standard for RETW). |
| 99 | **Will you need a ride back from the event?** | Other Travel Logistics | Radio | Yes | `Yes`, `I will arrange my own transportation` |
| 100 | **Will you need a ride to the event?** | Other Travel Logistics | Radio | Yes | `Yes`, `I will arrange my own transportation` |
| 101 | **Will you need local transportation to off-site fellowship venue(s)?** | Other Travel Logistics | Radio | Yes | `Yes`, `No`, `I will arrange my own ride` |
