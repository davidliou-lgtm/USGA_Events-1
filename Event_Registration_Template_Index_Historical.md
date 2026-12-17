# Event Registration Template Index (Historical & Active)

## Overview
This document serves as the authoritative historical and operational index for all **20 standardized event templates** built into the USGA Event Registration Form Generator. It details each template's primary purpose, target audience, minor inclusion policy, exact field counts, and the complete enumerated sequence of fields configured in the Master Templates database (`setupTemplates` in `Code.gs`).

> [!NOTE]
> **Version 2.10.3–3.0.5 Updates (November–December 2026):**
> - The legacy `Birth year` field has been fully deprecated and removed from all event templates (including OATS, PMVP, NATS, and SSC).
> - The validated `Age` field (1–99 integer) has been standardized and added across all templates involving minors (`SMC`, `MMP`, `MVP Workshop`, `NYTS`, `SSC`, `YASC`, `CYSC`).
> - For 18+ adult events (`OATS`, `NATS`, `PMVP`), `Birth year` was removed without requiring age collection.
> - Added templates #18 (`Religious Education Teachers Workshop (RETW)`), #19 (`Youth Visitation`), and #20 (`Regional Youth Fellowship`).

---

## Master Template Matrix

| # | Template Name | Target Audience | Includes Minors? | Travel Logistics | Exact Field Count |
|---|---|---|:---:|:---:|:---:|
| 1 | **Online National Sacred Music Workshop** | Church musicians & choir members | No | None (Virtual) | **14** |
| 2 | **National Evangelical Workers' Workshop (NEWW)** | Evangelical workers & personal evangelism teams | No | Flight + Train/Bus | **36** |
| 3 | **Online National Adult Theological Seminar (OATS)** | Adult members (General) | No | None (Virtual) | **15** |
| 4 | **National Marriage Coordinators' Workshop (NMCW)** | Marriage counseling teams & coordinators | No | Flight + Train/Bus | **36** |
| 5 | **Sacred Music Camp (SMC)** | Youth musicians & choir students | **Yes** | Local / Self | **19** |
| 6 | **Music Ministry Program (MMP)** *(formerly SWR MMP)* | Regional/national youth music students | **Yes** | Flight (Arrival/Departure) | **21** |
| 7 | **Ministry Volunteer Program (MVP) Workshop** | Youth & young adult ministry volunteers | **Yes** | Flight + Train/Bus | **39** |
| 8 | **National Youth Theological Seminar (NYTS) - All Years** | High school & college theological students | **Yes** | Flight + Train/Bus | **41** |
| 9 | **Pioneer Volunteer Ministry Program (PMVP)** | Pioneer servitude volunteers | No | Flight + Train/Bus | **39** |
| 10 | **National Youth Servitude Training (NYST)** | Youth servitude leaders & workers | No | Flight + Train/Bus | **37** |
| 11 | **National Youth Fellowship (NYF)** | College youth & young adults | No | Flight Only | **29** |
| 12 | **USGA Ministers Workshop** | Full-time ordained ministers & pastors | No | Flight + Train/Bus | **34** |
| 13 | **National Adult Theological Seminar (NATS)** | Adult members (In-Person theological studies) | No | Flight + Train/Bus | **38** |
| 14 | **National Church Conference (NCC)** | Church delegates, church council, observers | No | Flight + Train/Bus | **34** |
| 15 | **Student Spiritual Convocation (SSC)** | Elementary, Junior High & High School youth | **Yes** | Flight + Train/Bus | **48** |
| 16 | **Young Adult Spiritual Convocation (YASC)** | Working young adults & post-college members | **Yes** | Flight + Train/Bus | **42** |
| 17 | **College Youth Spiritual Convocation (CYSC)** | College & university students | **Yes** | Flight + Train/Bus | **40** |
| 18 | **Religious Education Teachers Workshop (RETW)** | Regional religious education teachers & educators | No | Flight + Train/Bus | **44** |
| 19 | **Youth Visitation** | Regional youth and young adults (18+) | No | Carpool / Self | **19** |
| 20 | **Regional Youth Fellowship** | Regional youth (`J2`, `College`, `Post-College and Above`) | No *(optional via standard toggle)* | Flight + Train/Bus + Local Shuttle | **45** |

---

## Complete Template Field Sequences

### 1. Online National Sacred Music Workshop (14 fields)
* **Audience:** Choir directors, pianists, vocalists, and sacred music volunteers attending remotely.
* **Travel Logistics:** None (Virtual attendance).
1. `First Name`
2. `Last Name`
3. `Email`
4. `Local Church`
5. `I am a baptized member of the True Jesus Church`
6. `I have received the Holy Spirit`
7. `Emergency Contact Person`
8. `Emergency Contact Relationship`
9. `Emergency Contact Phone`
10. `I need lodging before the event`
11. `Sleep Preferences & Habits (select all that apply)`
12. `Food/Medicine Restrictions`
13. `Other Special Needs/Accommodations (e.g., mobility assistance)`
14. `I need lodging after the event`

---

### 2. National Evangelical Workers' Workshop (NEWW) (36 fields)
* **Audience:** Personal evangelism teams, gospel outreach coordinators, and ministers.
* **Travel Logistics:** Full Flight and Train/Bus logistics.
1. `First Name`
2. `Last Name`
3. `Email`
4. `Phone`
5. `Gender`
6. `Local Church`
7. `Emergency Contact Person`
8. `Emergency Contact Relationship`
9. `Emergency Contact Phone`
10. `I will attend...`
11. `Participant can help with the following`
12. `Arrival Details`
13. `Arrival Date`
14. `Arrival Time`
15. `Departing City/Airport`
16. `Arrival City/Airport`
17. `Arrival Airline`
18. `Arrival Flight Number`
19. `Arrival Train/Bus Station`
20. `Arrival Carrier`
21. `Arrival Train/Bus Number`
22. `Departure Details`
23. `Departure Date`
24. `Departure Time`
25. `Departure City/Airport`
26. `Destination City/Airport`
27. `Departure Airline`
28. `Departure Flight Number`
29. `Departure Train/Bus Station`
30. `Departure Carrier`
31. `Departure Train/Bus Number`
32. `I need lodging before the event`
33. `Sleep Preferences & Habits (select all that apply)`
34. `Food/Medicine Restrictions`
35. `Other Special Needs/Accommodations (e.g., mobility assistance)`
36. `I need lodging after the event`

---

### 3. Online National Adult Theological Seminar (OATS) (15 fields)
* **Audience:** Adult members seeking intensive theological study remotely.
* **Travel Logistics:** None (Virtual attendance).
1. `First Name`
2. `Last Name`
3. `Email`
4. `Birth year`
5. `I am a baptized member of the True Jesus Church`
6. `I have received the Holy Spirit`
7. `Emergency Contact Person`
8. `Emergency Contact Relationship`
9. `Emergency Contact Phone`
10. `I will attend...`
11. `I need lodging before the event`
12. `Sleep Preferences & Habits (select all that apply)`
13. `Food/Medicine Restrictions`
14. `Other Special Needs/Accommodations (e.g., mobility assistance)`
15. `I need lodging after the event`

---

### 4. National Marriage Coordinators' Workshop (NMCW) (36 fields)
* **Audience:** Church marriage counselors, pastoral counseling teams, and coordinators.
* **Travel Logistics:** Full Flight and Train/Bus logistics.
1. `First Name`
2. `Last Name`
3. `Local Church`
4. `Phone`
5. `Email`
6. `Gender`
7. `I am a baptized member of the True Jesus Church`
8. `I have received the Holy Spirit`
9. `Emergency Contact Person`
10. `Emergency Contact Relationship`
11. `Emergency Contact Phone`
12. `Arrival Details`
13. `Arrival Date`
14. `Arrival Time`
15. `Departing City/Airport`
16. `Arrival City/Airport`
17. `Arrival Airline`
18. `Arrival Flight Number`
19. `Arrival Train/Bus Station`
20. `Arrival Carrier`
21. `Arrival Train/Bus Number`
22. `Departure Details`
23. `Departure Date`
24. `Departure Time`
25. `Departure City/Airport`
26. `Destination City/Airport`
27. `Departure Airline`
28. `Departure Flight Number`
29. `Departure Train/Bus Station`
30. `Departure Carrier`
31. `Departure Train/Bus Number`
32. `I need lodging before the event`
33. `Sleep Preferences & Habits (select all that apply)`
34. `Food/Medicine Restrictions`
35. `Other Special Needs/Accommodations (e.g., mobility assistance)`
36. `I need lodging after the event`

---

### 5. Sacred Music Camp (SMC) (19 fields)
* **Audience:** Youth choir members, vocalists, and instrumentalists.
* **Minor Safeguarding:** Mandatory minor disclaimer, Age validation, and Parent/Guardian authorization.
1. `First Name`
2. `Last Name`
3. `Email`
4. `Minor's Email (at least 13 years of age)`
5. `Phone`
6. `Gender`
7. `Local Church`
8. `I am a baptized member of the True Jesus Church`
9. `I have received the Holy Spirit`
10. `Emergency Contact Person`
11. `Emergency Contact Relationship`
12. `Emergency Contact Phone`
13. `I need lodging before the event`
14. `Sleep Preferences & Habits (select all that apply)`
15. `Food/Medicine Restrictions`
16. `Other Special Needs/Accommodations (e.g., mobility assistance)`
17. `I need lodging after the event`
18. `Dress Code Agreement`
19. `Name of Parent/Guardian (if Participant is under 18)`

---

### 6. Southwest Region Music Ministry Program (MMP) (21 fields)
* **Audience:** Regional youth music students and instrumentalists.
* **Minor Safeguarding:** Mandatory minor disclaimer and Parent/Guardian authorization.
1. `First Name`
2. `Last Name`
3. `Email`
4. `Minor's Email (at least 13 years of age)`
5. `Phone`
6. `Gender`
7. `I am a baptized member of the True Jesus Church`
8. `I have received the Holy Spirit`
9. `Emergency Contact Person`
10. `Emergency Contact Relationship`
11. `Emergency Contact Phone`
12. `Participant can help with the following`
13. `Arrival Details`
14. `Departure Details`
15. `I need lodging before the event`
16. `Sleep Preferences & Habits (select all that apply)`
17. `Food/Medicine Restrictions`
18. `Other Special Needs/Accommodations (e.g., mobility assistance)`
19. `I need lodging after the event`
20. `Dress Code Agreement`
21. `Name of Parent/Guardian (if Participant is under 18)`

---

### 7. Ministry Volunteer Program (MVP) Workshop (39 fields)
* **Audience:** Youth and young adult ministry volunteers.
* **Minor Safeguarding:** Enabled for high school and college youth volunteers.
1. `First Name`
2. `Last Name`
3. `Gender`
4. `Email`
5. `Minor's Email (at least 13 years of age)`
6. `Phone`
7. `Local Church`
8. `I am a baptized member of the True Jesus Church`
9. `I have received the Holy Spirit`
10. `Emergency Contact Person`
11. `Emergency Contact Relationship`
12. `Emergency Contact Phone`
13. `Arrival Details`
14. `Arrival Date`
15. `Arrival Time`
16. `Departing City/Airport`
17. `Arrival City/Airport`
18. `Arrival Airline`
19. `Arrival Flight Number`
20. `Arrival Train/Bus Station`
21. `Arrival Carrier`
22. `Arrival Train/Bus Number`
23. `Departure Details`
24. `Departure Date`
25. `Departure Time`
26. `Departure City/Airport`
27. `Destination City/Airport`
28. `Departure Airline`
29. `Departure Flight Number`
30. `Departure Train/Bus Station`
31. `Departure Carrier`
32. `Departure Train/Bus Number`
33. `I need lodging before the event`
34. `Sleep Preferences & Habits (select all that apply)`
35. `Food/Medicine Restrictions`
36. `Other Special Needs/Accommodations (e.g., mobility assistance)`
37. `I need lodging after the event`
38. `Dress Code Agreement`
39. `Name of Parent/Guardian (if Participant is under 18)`

---

### 8. National Youth Theological Seminar (NYTS) - All Years (41 fields)
* **Audience:** High school and college-aged youth preparing for intensive theological ministry.
* **Minor Safeguarding:** Enabled. Includes host church lodging confirmation and dress code.
1. `First Name`
2. `Last Name`
3. `Email`
4. `Minor's Email (at least 13 years of age)`
5. `Phone`
6. `Gender`
7. `Local Church`
8. `I am a baptized member of the True Jesus Church`
9. `I have received the Holy Spirit`
10. `Emergency Contact Person`
11. `Emergency Contact Relationship`
12. `Emergency Contact Phone`
13. `Participant can help with the following`
14. `Arrival Details`
15. `Arrival Date`
16. `Arrival Time`
17. `Departing City/Airport`
18. `Arrival City/Airport`
19. `Arrival Airline`
20. `Arrival Flight Number`
21. `Arrival Train/Bus Station`
22. `Arrival Carrier`
23. `Arrival Train/Bus Number`
24. `Departure Details`
25. `Departure Date`
26. `Departure Time`
27. `Departure City/Airport`
28. `Destination City/Airport`
29. `Departure Airline`
30. `Departure Flight Number`
31. `Departure Train/Bus Station`
32. `Departure Carrier`
33. `Departure Train/Bus Number`
34. `I need lodging before the event`
35. `Sleep Preferences & Habits (select all that apply)`
36. `Food/Medicine Restrictions`
37. `Other Special Needs/Accommodations (e.g., mobility assistance)`
38. `I need lodging after the event`
39. `I will be staying at the hosting church.`
40. `Dress Code Agreement`
41. `Name of Parent/Guardian (if Participant is under 18)`

---

### 9. Pioneer Volunteer Ministry Program (PMVP) (39 fields)
* **Audience:** Adults and pioneer servitude workers.
1. `First Name`
2. `Last Name`
3. `Email`
4. `Phone`
5. `Gender`
6. `Local Church`
7. `Birth year`
8. `I am a baptized member of the True Jesus Church`
9. `I have received the Holy Spirit`
10. `Emergency Contact Person`
11. `Emergency Contact Relationship`
12. `Emergency Contact Phone`
13. `Participant can help with the following`
14. `Arrival Details`
15. `Arrival Date`
16. `Arrival Time`
17. `Departing City/Airport`
18. `Arrival City/Airport`
19. `Arrival Airline`
20. `Arrival Flight Number`
21. `Arrival Train/Bus Station`
22. `Arrival Carrier`
23. `Arrival Train/Bus Number`
24. `Departure Details`
25. `Departure Date`
26. `Departure Time`
27. `Departure City/Airport`
28. `Destination City/Airport`
29. `Departure Airline`
30. `Departure Flight Number`
31. `Departure Train/Bus Station`
32. `Departure Carrier`
33. `Departure Train/Bus Number`
34. `I need lodging before the event`
35. `Sleep Preferences & Habits (select all that apply)`
36. `Food/Medicine Restrictions`
37. `Other Special Needs/Accommodations (e.g., mobility assistance)`
38. `I need lodging after the event`
39. `I will be staying at the hosting church.`

---

### 10. National Youth Servitude Training (NYST) (37 fields)
* **Audience:** Youth leaders and servitude trainees.
1. `First Name`
2. `Last Name`
3. `Email`
4. `Phone`
5. `Gender`
6. `Local Church`
7. `I am a baptized member of the True Jesus Church`
8. `I have received the Holy Spirit`
9. `Emergency Contact Person`
10. `Emergency Contact Relationship`
11. `Emergency Contact Phone`
12. `Participant can help with the following`
13. `Arrival Details`
14. `Arrival Date`
15. `Arrival Time`
16. `Departing City/Airport`
17. `Arrival City/Airport`
18. `Arrival Airline`
19. `Arrival Flight Number`
20. `Arrival Train/Bus Station`
21. `Arrival Carrier`
22. `Arrival Train/Bus Number`
23. `Departure Details`
24. `Departure Date`
25. `Departure Time`
26. `Departure City/Airport`
27. `Destination City/Airport`
28. `Departure Airline`
29. `Departure Flight Number`
30. `Departure Train/Bus Station`
31. `Departure Carrier`
32. `Departure Train/Bus Number`
33. `I need lodging before the event`
34. `Sleep Preferences & Habits (select all that apply)`
35. `Food/Medicine Restrictions`
36. `Other Special Needs/Accommodations (e.g., mobility assistance)`
37. `I need lodging after the event`

---

### 11. National Youth Fellowship (NYF) (29 fields)
* **Audience:** College youth and young adult fellowship members.
* **Travel Logistics:** Direct flight arrangements.
1. `First Name`
2. `Last Name`
3. `Email`
4. `Gender`
5. `Local Church`
6. `I am a baptized member of the True Jesus Church`
7. `Emergency Contact Person`
8. `Emergency Contact Relationship`
9. `Emergency Contact Phone`
10. `Are you in: College/Working`
11. `Participant can help with the following`
12. `I need lodging before the event`
13. `Sleep Preferences & Habits (select all that apply)`
14. `Food/Medicine Restrictions`
15. `Other Special Needs/Accommodations (e.g., mobility assistance)`
16. `I need lodging after the event`
17. `Medical Consent and Liability Release Consent`
18. `Departing City/Airport`
19. `Arrival City/Airport`
20. `Arrival Date`
21. `Arrival Time`
22. `Arrival Airline`
23. `Arrival Flight Number`
24. `Departure Date`
25. `Departure Time`
26. `Departure City/Airport`
27. `Destination City/Airport`
28. `Departure Airline`
29. `Departure Flight Number`

---

### 12. USGA Ministers Workshop (34 fields)
* **Audience:** Full-time ordained ministers and pastors.
1. `First Name`
2. `Last Name`
3. `Email`
4. `Phone`
5. `Gender`
6. `Local Church`
7. `Emergency Contact Person`
8. `Emergency Contact Relationship`
9. `Emergency Contact Phone`
10. `Arrival Details`
11. `Arrival Date`
12. `Arrival Time`
13. `Departing City/Airport`
14. `Arrival City/Airport`
15. `Arrival Airline`
16. `Arrival Flight Number`
17. `Arrival Train/Bus Station`
18. `Arrival Carrier`
19. `Arrival Train/Bus Number`
20. `Departure Details`
21. `Departure Date`
22. `Departure Time`
23. `Departure City/Airport`
24. `Destination City/Airport`
25. `Departure Airline`
26. `Departure Flight Number`
27. `Departure Train/Bus Station`
28. `Departure Carrier`
29. `Departure Train/Bus Number`
30. `I need lodging before the event`
31. `Sleep Preferences & Habits (select all that apply)`
32. `Food/Medicine Restrictions`
33. `Other Special Needs/Accommodations (e.g., mobility assistance)`
34. `I need lodging after the event`

---

### 13. National Adult Theological Seminar (NATS) (38 fields)
* **Audience:** Adult members attending in-person theological seminar.
1. `First Name`
2. `Last Name`
3. `Email`
4. `Birth year`
5. `Gender`
6. `Local Church`
7. `I am a baptized member of the True Jesus Church`
8. `I have received the Holy Spirit`
9. `Emergency Contact Person`
10. `Emergency Contact Relationship`
11. `Emergency Contact Phone`
12. `Participant can help with the following`
13. `Arrival Details`
14. `Arrival Date`
15. `Arrival Time`
16. `Departing City/Airport`
17. `Arrival City/Airport`
18. `Arrival Airline`
19. `Arrival Flight Number`
20. `Arrival Train/Bus Station`
21. `Arrival Carrier`
22. `Arrival Train/Bus Number`
23. `Departure Details`
24. `Departure Date`
25. `Departure Time`
26. `Departure City/Airport`
27. `Destination City/Airport`
28. `Departure Airline`
29. `Departure Flight Number`
30. `Departure Train/Bus Station`
31. `Departure Carrier`
32. `Departure Train/Bus Number`
33. `I need lodging before the event`
34. `Sleep Preferences & Habits (select all that apply)`
35. `Food/Medicine Restrictions`
36. `Other Special Needs/Accommodations (e.g., mobility assistance)`
37. `I need lodging after the event`
38. `I will be staying at the hosting church.`

---

### 14. National Church Conference (NCC) (34 fields)
* **Audience:** Church council members, ordained ministers, delegates, and observers.
* **Auto-Injected Policy:** Pre-fills and locks the Official Eligibility Disclaimer ("This is not an open conference...").
1. `First Name`
2. `Last Name`
3. `Local Church`
4. `Email`
5. `Phone`
6. `Gender`
7. `Emergency Contact Person`
8. `Emergency Contact Relationship`
9. `Emergency Contact Phone`
10. `Arrival Details`
11. `Arrival Date`
12. `Arrival Time`
13. `Departing City/Airport`
14. `Arrival City/Airport`
15. `Arrival Airline`
16. `Arrival Flight Number`
17. `Arrival Train/Bus Station`
18. `Arrival Carrier`
19. `Arrival Train/Bus Number`
20. `Departure Details`
21. `Departure Date`
22. `Departure Time`
23. `Departure City/Airport`
24. `Destination City/Airport`
25. `Departure Airline`
26. `Departure Flight Number`
27. `Departure Train/Bus Station`
28. `Departure Carrier`
29. `Departure Train/Bus Number`
30. `I need lodging before the event`
31. `Sleep Preferences & Habits (select all that apply)`
32. `Food/Medicine Restrictions`
33. `Other Special Needs/Accommodations (e.g., mobility assistance)`
34. `I need lodging after the event`

---

### 15. Student Spiritual Convocation (SSC) (48 fields)
* **Audience:** Elementary, Junior High, and High School students (Grades 4–12; E2, J1, J2 classes).
* **Workflows:** Dynamic class filtering, Age integer validation (1–99), parent/guardian authorizations, interpretation assistance, sleeping bag requests, full travel branching.
1. `First Name`
2. `Last Name`
3. `Class to attend` *(Dynamically filtered: E2, J1, J2)*
4. `Grade (As of September)`
5. `Gender`
6. `Local Church`
7. `Age` *(Enforced whole integer 1–99)*
8. `Name of Parent/Guardian (if Participant is under 18)`
9. `Email` *(Parent/guardian primary email)*
10. `Minor's Email (at least 13 years of age)`
11. `I am a baptized member of the True Jesus Church`
12. `I have received the Holy Spirit`
13. `Emergency Contact Person`
14. `Emergency Contact Relationship`
15. `Emergency Contact Phone`
16. `Participant can help with the following`
17. `Do you need someone to interpret for you in class?`
18. `Interpretation Language`
19. `Sleeping Bag/Pillow`
20. `Arrival Details`
21. `Arrival Date`
22. `Arrival Time`
23. `Departing City/Airport`
24. `Arrival City/Airport`
25. `Arrival Airline`
26. `Arrival Flight Number`
27. `Arrival Train/Bus Station`
28. `Arrival Carrier`
29. `Arrival Train/Bus Number`
30. `Departure Details`
31. `Departure Date`
32. `Departure Time`
33. `Departure City/Airport`
34. `Destination City/Airport`
35. `Departure Airline`
36. `Departure Flight Number`
37. `Departure Train/Bus Station`
38. `Departure Carrier`
39. `Departure Train/Bus Number`
40. `I need lodging before the event`
41. `Sleep Preferences & Habits (select all that apply)`
42. `Food/Medicine Restrictions`
43. `Other Special Needs/Accommodations (e.g., mobility assistance)`
44. `I need lodging after the event`
45. `Dress Code Agreement`
46. `General Media Release Consent`
47. `Medical Consent and Liability Release Consent`
48. `Signature by Participant/Authorized Signatory`

---

### 16. Young Adult Spiritual Convocation (YASC) (42 fields)
* **Audience:** Working young adults, college graduates, and post-college members.
* **Workflows:** College/working status, hosting church lodging, dress code agreement, full travel branching.
1. `First Name`
2. `Last Name`
3. `Email`
4. `Minor's Email (at least 13 years of age)`
5. `Phone`
6. `Gender`
7. `Local Church`
8. `I am a baptized member of the True Jesus Church`
9. `I have received the Holy Spirit`
10. `Emergency Contact Person`
11. `Emergency Contact Relationship`
12. `Emergency Contact Phone`
13. `Are you in: College/Working`
14. `Participant can help with the following`
15. `Arrival Details`
16. `Arrival Date`
17. `Arrival Time`
18. `Departing City/Airport`
19. `Arrival City/Airport`
20. `Arrival Airline`
21. `Arrival Flight Number`
22. `Arrival Train/Bus Station`
23. `Arrival Carrier`
24. `Arrival Train/Bus Number`
25. `Departure Details`
26. `Departure Date`
27. `Departure Time`
28. `Departure City/Airport`
29. `Destination City/Airport`
30. `Departure Airline`
31. `Departure Flight Number`
32. `Departure Train/Bus Station`
33. `Departure Carrier`
34. `Departure Train/Bus Number`
35. `I need lodging before the event`
36. `Sleep Preferences & Habits (select all that apply)`
37. `Food/Medicine Restrictions`
38. `Other Special Needs/Accommodations (e.g., mobility assistance)`
39. `I need lodging after the event`
40. `I will be staying at the hosting church.`
41. `Dress Code Agreement`
42. `Name of Parent/Guardian (if Participant is under 18)`

---

### 17. College Youth Spiritual Convocation (CYSC) (40 fields)
* **Audience:** College and university students (including incoming freshmen under 18).
* **Workflows:** Dynamic region/season title generation, youth safeguarding, dress code, full travel logistics.
1. `First Name`
2. `Last Name`
3. `Email`
4. `Minor's Email (at least 13 years of age)`
5. `Phone`
6. `Gender`
7. `Local Church`
8. `I am a baptized member of the True Jesus Church`
9. `I have received the Holy Spirit`
10. `Emergency Contact Person`
11. `Emergency Contact Relationship`
12. `Emergency Contact Phone`
13. `Participant can help with the following`
14. `Arrival Details`
15. `Arrival Date`
16. `Arrival Time`
17. `Departing City/Airport`
18. `Arrival City/Airport`
19. `Arrival Airline`
20. `Arrival Flight Number`
21. `Arrival Train/Bus Station`
22. `Arrival Carrier`
23. `Arrival Train/Bus Number`
24. `Departure Details`
25. `Departure Date`
26. `Departure Time`
27. `Departure City/Airport`
28. `Destination City/Airport`
29. `Departure Airline`
30. `Departure Flight Number`
31. `Departure Train/Bus Station`
32. `Departure Carrier`
33. `Departure Train/Bus Number`
34. `I need lodging before the event`
35. `Sleep Preferences & Habits (select all that apply)`
36. `Food/Medicine Restrictions`
37. `Other Special Needs/Accommodations (e.g., mobility assistance)`
38. `I need lodging after the event`
39. `Dress Code Agreement`
40. `Name of Parent/Guardian (if Participant is under 18)`

---

### 18. Religious Education Teachers Workshop (RETW) (44 fields)
* **Audience:** Regional religious education teachers and educators across all regions.
* **Workflows:** Teaching assignment inventory, dynamic attendance dates, childcare branching (`Do you need childcare?`), full Flight + Train/Bus travel logistics, and standard legal waivers.
1. `First Name`
2. `Last Name`
3. `Email`
4. `Phone`
5. `Gender`
6. `Local Church`
7. `Emergency Contact Person`
8. `Emergency Contact Relationship`
9. `Emergency Contact Phone`
10. `Which class(es) do you currently teach?`
11. `Dates I will attend`
12. `Participant can help with the following`
13. `Do you need childcare?`
14. `Please list the ages of your child(ren)`
15. `Arrival Details`
16. `Arrival Date`
17. `Arrival Time`
18. `Departing City/Airport`
19. `Arrival City/Airport`
20. `Arrival Airline`
21. `Arrival Flight Number`
22. `Arrival Train/Bus Station`
23. `Arrival Carrier`
24. `Arrival Train/Bus Number`
25. `Departure Details`
26. `Departure Date`
27. `Departure Time`
28. `Departure City/Airport`
29. `Destination City/Airport`
30. `Departure Airline`
31. `Departure Flight Number`
32. `Departure Train/Bus Station`
33. `Departure Carrier`
34. `Departure Train/Bus Number`
35. `I will be staying at the hosting church.`
36. `Specify exact dates of arrival/departure for lodging`
37. `I need lodging before the event`
38. `I need lodging after the event`
39. `Sleeping Bag/Pillow`
40. `Food/Medicine Restrictions`
41. `Other Special Needs/Accommodations (e.g., mobility assistance)`
42. `General Media Release Consent`
43. `Medical Consent and Liability Release Consent`
44. `Signature by Participant/Authorized Signatory`

---

### 19. Youth Visitation (19 fields)
* **Audience:** Regional youth and young adults (18+) participating in inter-church visitations.
* **Workflows:** Regional 18+ workflow with dynamic regional `Local Church` Radio list from `Airport Mapping` (+ `Other:`), carpool/driver planning, and standard legal waivers.
1. `First Name`
2. `Last Name`
3. `Email`
4. `Phone`
5. `Gender`
6. `Local Church`
7. `Emergency Contact Person`
8. `Emergency Contact Relationship`
9. `Emergency Contact Phone`
10. `Will you need a ride to the event?`
11. `Will you need a ride back from the event?`
12. `When is the EARLIEST you can depart for the event?`
13. `Are you able and willing to help as a driver?`
14. `Return Trip Availability`
15. `Food/Medicine Restrictions`
16. `Additional Comments`
17. `General Media Release Consent`
18. `Medical Consent and Liability Release Consent`
19. `Signature by Participant/Authorized Signatory`

---

### 20. Regional Youth Fellowship (45 fields)
* **Audience:** Regional youth (`J2`, `College`, `Post-College and Above`) participating in regional fellowship gatherings.
* **Workflows:** Regional `Local Church` Radio list from `Airport Mapping`, midnight-normalized `Dates I will attend` and time-aware `Meals Needed`, full Flight + Train/Bus travel branching, local venue shuttle, host church lodging & bedding (`Sleeping Bag/Pillow`), and standard legal waivers (`includesMinors` defaults to `No` with standard toggle available).
1. `First Name`
2. `Last Name`
3. `Email`
4. `Phone`
5. `Gender`
6. `Age Group`
7. `Local Church`
8. `Emergency Contact Person`
9. `Emergency Contact Relationship`
10. `Emergency Contact Phone`
11. `Voice part(s)`
12. `Dates I will attend`
13. `Meals Needed`
14. `Arrival Details`
15. `Arrival Date`
16. `Arrival Time`
17. `Departing City/Airport`
18. `Arrival City/Airport`
19. `Arrival Airline`
20. `Arrival Flight Number`
21. `Arrival Train/Bus Station`
22. `Arrival Carrier`
23. `Arrival Train/Bus Number`
24. `Departure Details`
25. `Departure Date`
26. `Departure Time`
27. `Departure City/Airport`
28. `Destination City/Airport`
29. `Departure Airline`
30. `Departure Flight Number`
31. `Departure Train/Bus Station`
32. `Departure Carrier`
33. `Departure Train/Bus Number`
34. `Will you need local transportation to off-site fellowship venue(s)?`
35. `I will be staying at the hosting church.`
36. `I need lodging before the event`
37. `I need lodging after the event`
38. `Sleeping Bag/Pillow`
39. `Sleep Preferences & Habits (select all that apply)`
40. `Food/Medicine Restrictions`
41. `Other Special Needs/Accommodations (e.g., mobility assistance)`
42. `General Media Release Consent`
43. `Medical Consent and Liability Release Consent`
44. `Signature by Participant/Authorized Signatory`
45. `Additional Comments`
