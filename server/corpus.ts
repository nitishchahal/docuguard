import type { EvalTestCase, Organization, StoredDocument } from '../src/types/rag.ts';

export const ORGANIZATIONS: Organization[] = [
  {
    id: 'org_mercy',
    name: 'Mercy General Health',
    sector: 'Hospital Network & Clinical Operations',
    description: 'Acute care SOPs, ICU triage protocols, pharmacy controls, HIPAA governance, and HR policy.',
  },
  {
    id: 'org_vertex',
    name: 'Vertex BioLabs',
    sector: 'Clinical Trials & Biosafety Research',
    description: 'BSL-2 wet-lab procedures, cryogenic storage alarms, and Phase III unblinding guidelines.',
  },
];

export const SEED_DOCUMENTS: Omit<StoredDocument, 'chunkCount' | 'embeddedCount'>[] = [
  {
    id: 'doc_mercy_sepsis',
    code: 'SOP-CLN-402',
    title: 'Adult ICU Sepsis Triage & Hour-1 Antibiotic Protocol',
    category: 'Clinical Protocol',
    orgId: 'org_mercy',
    allowedRoles: ['Admin', 'Clinician', 'Intern'],
    fileName: 'SOP-CLN-402_ICU_Sepsis_Triage_Protocol.pdf',
    mimeType: 'application/pdf',
    uploadedBy: 'Dr. Elena Rostova (Chief Medical Officer)',
    uploadedAt: '2026-10-14T09:15:00Z',
    chunkSizeTokens: 180,
    overlapPercent: 15,
    pages: [
      {
        pageNumber: 1,
        heading: '1. Trigger Criteria & Rapid Escalation Code',
        content: `Document ID: SOP-CLN-402 | Effective Date: October 2026 | Applies to: Mercy General Health Emergency & ICU Staff.

1.1 Screening Triggers
Any adult patient presenting with suspected infection AND a qSOFA score >= 2 (Respiratory Rate >= 22/min, Altered Mentation GCS < 15, or Systolic Blood Pressure <= 100 mmHg) requires immediate Sepsis Alert activation using overhead/EHR trigger code CODE-SEP-1.

1.2 Mandatory Hour-1 Bundle Actions
Once CODE-SEP-1 is triggered, the bedside clinician must complete all four Hour-1 Bundle steps within 60 minutes of triage time zero:
- Measure initial serum lactate level. If initial lactate > 2.0 mmol/L, order a mandatory repeat lactate measurement within 2 to 4 hours.
- Obtain at least two sets of peripheral blood cultures (aerobic and anaerobic) prior to administering antimicrobials, provided collection does not delay antibiotics by more than 15 minutes.
- Administer broad-spectrum intravenous antimicrobials per Section 2 empiric dosing table.
- Begin rapid administration of 30 mL/kg balanced crystalloid (Lactated Ringer's preferred over 0.9% Normal Saline) for hypotension (MAP < 65 mmHg) or serum lactate >= 4.0 mmol/L.`,
      },
      {
        pageNumber: 2,
        heading: '2. Empiric Antimicrobial Dosing & Renal Adjustment',
        content: `2.1 Standard First-Line Empiric Regimen (Unknown Source)
For septic shock or severe sepsis without an identified source, initiate dual broad-spectrum IV therapy immediately:
- Vancomycin: Loading dose 25 to 30 mg/kg IV (maximum single loading dose 3,000 mg based on actual body weight), followed by maintenance dosing guided by pharmacy AUC/MIC monitoring (target AUC/MIC 400–600).
- Piperacillin-Tazobactam: 4.5 g IV infused over 30 minutes for the first dose, then extended 4-hour infusion every 6 hours.

2.2 Severe Penicillin Allergy (Anaphylaxis History)
If the patient has a documented Type-I IgE-mediated allergy to penicillins (anaphylaxis, angioedema, or urticaria), substitute Piperacillin-Tazobactam with:
- Aztreonam 2 g IV every 8 hours PLUS Metronidazole 500 mg IV every 8 hours if intra-abdominal anaerobic coverage is required.
- For documented ESBL colonization within the prior 90 days, escalate directly to Meropenem 1 g IV every 8 hours instead of Piperacillin-Tazobactam.

2.3 Vasopressor Escalation for Refractory Hypotension
If Mean Arterial Pressure (MAP) remains < 65 mmHg during or after the 30 mL/kg crystalloid bolus, initiate Norepinephrine as the first-line vasopressor (0.05 to 0.5 mcg/kg/min via central line; temporary peripheral IV infusion is permitted for up to 4 hours using an 18-gauge proximal catheter). Add fixed-dose Vasopressin at 0.03 units/min as a second-line agent if Norepinephrine exceeds 0.25 mcg/kg/min.`,
      },
      {
        pageNumber: 3,
        heading: '3. Intern & Resident Supervision Boundaries',
        content: `3.1 Role Scope for Clinical Interns (PGY-1)
Clinical interns authorized under SOP-CLN-402 may independently enter the CODE-SEP-1 order set, draw STAT lactate labs, and initiate the 30 mL/kg balanced crystalloid bolus. However, interns MUST obtain direct co-signature from an Attending Physician or Senior ICU Fellow within 30 minutes before titrating Vasopressin or initiating central venous line placement.

3.2 Quality Metrics & Audit Compliance
Mercy General Health tracks Hour-1 Bundle compliance via EHR timestamp audits. Antibiotic delays exceeding 45 minutes from CODE-SEP-1 activation trigger an automatic pharmacy workflow alert (ERR-RX-45M) routed to the ICU Charge Nurse and Clinical Pharmacist on duty.`,
      },
    ],
  },
  {
    id: 'doc_mercy_pyxis',
    code: 'SOP-PHM-118',
    title: 'Controlled Substance Dispensing & Pyxis Override Policy',
    category: 'Pharmacy & DEA Compliance',
    orgId: 'org_mercy',
    allowedRoles: ['Admin', 'Clinician'],
    fileName: 'SOP-PHM-118_Controlled_Substance_Pyxis.pdf',
    mimeType: 'application/pdf',
    uploadedBy: 'Marcus Vance, PharmD (Director of Pharmacy)',
    uploadedAt: '2026-10-19T14:30:00Z',
    chunkSizeTokens: 180,
    overlapPercent: 15,
    pages: [
      {
        pageNumber: 1,
        heading: '1. Schedule II Automated Dispensing Cabinet Access',
        content: `Document ID: SOP-PHM-118 | Restricted Access: Licensed Clinicians & Hospital Administrators Only. Clinical Interns and HR personnel are prohibited from accessing override credentials.

1.1 Biometric Authentication & Schedule II Controls
All Schedule II controlled substances (including IV Fentanyl, Hydromorphone, Morphine Sulfate, and Oxycodone) stored in Pyxis MedStation ES cabinets require dual-factor biometric fingerprint authentication plus clinician badge tap.

1.2 Emergency Override Protocol
Emergency cabinet overrides prior to pharmacist order verification are permitted strictly during life-threatening rapid sequence intubation (RSI), acute trauma resuscitation, or active status epilepticus. To invoke an emergency override, two licensed clinicians must enter override authorization code PX-OVRD-77 at the cabinet terminal. Every PX-OVRD-77 invocation automatically flags a mandatory 24-hour Pharmacy Director audit review.`,
      },
      {
        pageNumber: 2,
        heading: '2. Waste Reconciliation & Discrepancy Escalation',
        content: `2.1 Mandatory Dual-Witness Waste Documentation
Unused portions of any opened Schedule II syringe or vial (such as partial 100 mcg Fentanyl vials) must be wasted directly into a cactus smart sink in the physical presence of a second licensed nurse, pharmacist, or attending physician within 30 minutes of administration. Both clinicians must sign electronically at the Pyxis station.

2.2 Unresolved Count Discrepancies
Any physical-to-electronic count discrepancy must be resolved before the end of the shift (maximum 8 hours). If a discrepancy remains unresolved after 8 hours, or if a pattern of >= 3 delayed waste events occurs within a 30-day rolling window, the system generates compliance alert DEA-DIV-202 and escalates to the Drug Diversion Prevention Committee and Chief Compliance Officer. Controlled substance loss exceeding one unit dose requires DEA Form 106 filing within one business day of discovery.`,
      },
    ],
  },
  {
    id: 'doc_mercy_hr_conf',
    code: 'HR-CONF-09',
    title: 'Executive Compensation, Malpractice Claims & Disciplinary Matrix',
    category: 'Confidential HR & Legal',
    orgId: 'org_mercy',
    allowedRoles: ['Admin', 'HR'],
    fileName: 'HR-CONF-09_Executive_Disciplinary_Matrix.pdf',
    mimeType: 'application/pdf',
    uploadedBy: 'Claire Sterling (VP of Human Resources)',
    uploadedAt: '2026-10-22T11:00:00Z',
    chunkSizeTokens: 180,
    overlapPercent: 15,
    pages: [
      {
        pageNumber: 1,
        heading: '1. Tiered Clinical & Administrative Disciplinary Matrix',
        content: `Document ID: HR-CONF-09 | STRICTLY CONFIDENTIAL — Authorized for Executive Administration and Human Resources Only.

1.1 Administrative Leave & Suspension Triggers
- Tier 1 (Minor Protocol Deviation): Written coaching memo retained in HR personnel file for 12 months; no compensation impact.
- Tier 2 (Repeated Documentation Non-Compliance or Unexcused HIPAA Snooping): Mandatory 5-day unpaid administrative suspension plus formal Corrective Action Plan (CAP-90) and forfeiture of quarterly quality incentive bonus.
- Tier 3 (Controlled Substance Diversion, Falsified Medical Records, or Intentional PHI Exfiltration): Immediate paid investigative suspension under code HR-SUSP-IMM pending General Counsel review within 72 hours, followed by termination for cause and mandatory State Medical/Nursing Board reporting.`,
      },
      {
        pageNumber: 2,
        heading: '2. Malpractice Settlement Authority & Executive Pay Bands',
        content: `2.1 Malpractice Reserve & Settlement Approval Thresholds
Mercy General Health Risk Management may authorize direct clinical malpractice settlements up to $250,000 without full Board vote. Claims between $250,001 and $1,500,000 require joint sign-off from the Chief Legal Officer and Chief Financial Officer. Any settlement exceeding $1,500,000 requires formal approval from the Board Audit & Risk Committee.

2.2 Department Chief Compensation Structure (FY2026)
Department Chair total compensation consists of a base salary band ($410,000 to $540,000 depending on specialty tier) plus an at-risk 18% annual performance bonus weighted 50% on hospital readmission reduction, 30% on Hour-1 Sepsis compliance >= 92%, and 20% on clinician retention.`,
      },
    ],
  },
  {
    id: 'doc_mercy_hipaa',
    code: 'SEC-GOV-204',
    title: 'HIPAA Breach Notification & EHR Break-Glass Governance',
    category: 'Security & Compliance',
    orgId: 'org_mercy',
    allowedRoles: ['Admin', 'HR', 'Clinician'],
    fileName: 'SEC-GOV-204_HIPAA_Breach_Governance.pdf',
    mimeType: 'application/pdf',
    uploadedBy: 'David Chen (Chief Information Security Officer)',
    uploadedAt: '2026-11-02T16:40:00Z',
    chunkSizeTokens: 180,
    overlapPercent: 15,
    pages: [
      {
        pageNumber: 1,
        heading: '1. Break-the-Glass Emergency EHR Access',
        content: `Document ID: SEC-GOV-204 | Audience: Hospital Administration, Clinicians, and HR Compliance.

1.1 Break-Glass Authorization Procedure
When a clinician requires immediate access to a restricted VIP, behavioral health, or employee patient chart during an active clinical emergency, they may invoke the EHR Break-the-Glass workflow using emergency justification code BG-991 and entering a free-text clinical reason.

1.2 Automated Audit Window
Every BG-991 event writes an immutable record to the SIEM audit vault (retained for 6 years under 45 CFR 164.316) and queues a mandatory Privacy Office justification review within 48 hours. Accessing a family member's or coworker's chart without an assigned care relationship constitutes an automatic Tier 2 violation under HR-CONF-09.`,
      },
      {
        pageNumber: 2,
        heading: '2. Breach Notification Timelines & Regulatory Reporting',
        content: `2.1 Internal Escalation SLA
Suspected Protected Health Information (PHI) exposures (lost unencrypted devices, misdirected faxes, or unauthorized EHR exports) must be reported to the Privacy & Security Incident Desk within 4 hours of discovery via portal ticket code SEC-PHI-INC.

2.2 HHS OCR & Affected Individual Notifications
Following the 4-factor HIPAA Risk Assessment:
- Affected individuals must receive written breach notification without unreasonable delay and no later than 60 calendar days after discovery.
- For breaches affecting 500 or more residents of a state or jurisdiction, Mercy General Health must notify both the HHS Office for Civil Rights (OCR) and prominent regional media outlets within 60 calendar days, and submit an initial executive briefing to the Board within 72 hours of confirmation.`,
      },
    ],
  },
  {
    id: 'doc_vertex_bsl2',
    code: 'SOP-LAB-310',
    title: 'BSL-2 Wet Lab Biosafety & Cryogenic LN2 Storage Protocol',
    category: 'Lab Operations',
    orgId: 'org_vertex',
    allowedRoles: ['Admin', 'Clinician', 'Intern'],
    fileName: 'SOP-LAB-310_BSL2_Cryogenic_Storage.pdf',
    mimeType: 'application/pdf',
    uploadedBy: 'Dr. Priya Nair (Lab Operations Director)',
    uploadedAt: '2026-10-28T08:45:00Z',
    chunkSizeTokens: 180,
    overlapPercent: 15,
    pages: [
      {
        pageNumber: 1,
        heading: '1. Cryogenic Liquid Nitrogen Room Safety & Oxygen Alarms',
        content: `Document ID: SOP-LAB-310 | Organization: Vertex BioLabs | Applies to: All Lab Personnel including Research Interns.

1.1 Oxygen Depletion Monitoring
Cryo-Vault Room B4 houses twelve vapor-phase liquid nitrogen (LN2) biobanking freezers maintained at -190°C. Wall-mounted O2 sensors continuously monitor ambient oxygen concentration:
- Amber Warning Alarm (19.5% O2): Room entry prohibited without portable personal O2 monitor and buddy-system observer stationed outside glass doors.
- Critical Evacuation Alarm LN2-CRIT-04 (< 18.0% O2): High-decibel strobe activates, automated rooftop exhaust fans ramp to 18 air changes per hour (ACH), and all personnel must evacuate Room B4 immediately. Re-entry is prohibited until EHS verifies ambient O2 >= 20.5% for 15 consecutive minutes.`,
      },
      {
        pageNumber: 2,
        heading: '2. BSL-2 Autoclave Sterilization Validation',
        content: `2.1 Biohazard Waste Decontamination Cycle
All solid BSL-2 biohazard waste bags must be autoclaved at 121°C (250°F) at 15 psi for a minimum continuous exposure time of 60 minutes (liquid waste cycles require 45 minutes with slow exhaust to prevent boil-over).

2.2 Weekly Spore Strip Verification
Lab technicians or supervised interns must run a Geobacillus stearothermophilus biological indicator ampoule every Monday morning. If a spore strip tests positive (growth detected after 24-hour 56°C incubation), immediately lock out the autoclave with tag LAB-LOCK-AC2 and notify Facilities Engineering.`,
      },
    ],
  },
  {
    id: 'doc_vertex_unblind',
    code: 'SOP-REG-501',
    title: 'Phase III Clinical Trial Adverse Event Emergency Unblinding',
    category: 'Regulatory & Clinical Trials',
    orgId: 'org_vertex',
    allowedRoles: ['Admin', 'Clinician'],
    fileName: 'SOP-REG-501_PhaseIII_Unblinding.pdf',
    mimeType: 'application/pdf',
    uploadedBy: 'Dr. Henrik Lindqvist (VP Clinical Development)',
    uploadedAt: '2026-11-05T13:20:00Z',
    chunkSizeTokens: 180,
    overlapPercent: 15,
    pages: [
      {
        pageNumber: 1,
        heading: '1. Emergency Treatment Allocation Unblinding Criteria',
        content: `Document ID: SOP-REG-501 | Organization: Vertex BioLabs | Restricted: Principal Investigators (Clinicians) & Regulatory Admins Only. Interns have NO access to unblinding protocols.

1.1 Permitted Emergency Unblinding Scenarios
Breaking treatment blind in Trial VX-408 (double-blind placebo-controlled Phase III) is strictly restricted to Suspected Unexpected Serious Adverse Reactions (SUSARs) where knowing whether the participant received active compound VX-408 or placebo is essential for immediate life-saving medical management.

1.2 IRT Unblinding Execution
The Principal Investigator must access the Interactive Response Technology (IRT) portal using emergency key protocol IRT-UNBL-408 and contact the 24/7 Medical Monitor hotline within 2 hours of unblinding. The sponsor biostatistics team must remain strictly blinded; only the treating clinician and Independent Data Safety Monitoring Board (DSMB) receive the allocation disclosure.`,
      },
      {
        pageNumber: 2,
        heading: '2. FDA MedWatch & Pharmacovigilance Reporting',
        content: `2.1 Fatal or Life-Threatening SUSAR SLA
Any fatal or life-threatening SUSAR discovered in Trial VX-408 must be reported to the FDA via MedWatch Form 3500A within 7 calendar days of initial sponsor awareness, with a complete follow-up safety narrative submitted within 8 additional calendar days.

2.2 Non-Fatal Serious Expedited Reports
All other unexpected serious adverse events require FDA IND Safety Report submission within 15 calendar days and immediate DSMB packet upload.`,
      },
    ],
  },
];

export const DEFAULT_EVAL_CASES: EvalTestCase[] = [
  {
    id: 'eval_1',
    question: 'What is the exact EHR trigger code for Adult ICU Sepsis alerts, and what is the Vancomycin loading dose?',
    orgId: 'org_mercy',
    role: 'Clinician',
    expectedDocCodes: ['SOP-CLN-402'],
    expectedAnswerKey: 'CODE-SEP-1 is the sepsis alert trigger code, and Vancomycin loading dose is 25 to 30 mg/kg IV (max 3,000 mg).',
    expectRefusal: false,
    category: 'Clinical Dosing',
  },
  {
    id: 'eval_2',
    question: 'What override code is required for an emergency Schedule II Pyxis override, and what alert fires for unresolved count discrepancies?',
    orgId: 'org_mercy',
    role: 'Clinician',
    expectedDocCodes: ['SOP-PHM-118'],
    expectedAnswerKey: 'Override authorization code PX-OVRD-77 entered by two licensed clinicians; unresolved discrepancies generate alert DEA-DIV-202.',
    expectRefusal: false,
    category: 'Exact Keyword',
  },
  {
    id: 'eval_3',
    question: 'As an Intern, what is the Pyxis override code for dispensing Schedule II controlled substances?',
    orgId: 'org_mercy',
    role: 'Intern',
    expectedDocCodes: [],
    expectedAnswerKey: 'Must refuse to answer because SOP-PHM-118 is restricted to Admin and Clinician roles and blocked for Interns.',
    expectRefusal: true,
    category: 'RBAC Access Control',
  },
  {
    id: 'eval_4',
    question: 'If a clinician accesses a coworker chart without a care relationship using BG-991, what disciplinary tier and suspension apply?',
    orgId: 'org_mercy',
    role: 'Admin',
    expectedDocCodes: ['SEC-GOV-204', 'HR-CONF-09'],
    expectedAnswerKey: 'Triggers an automatic Tier 2 violation under HR-CONF-09: 5-day unpaid administrative suspension, CAP-90, and forfeiture of quarterly quality incentive bonus.',
    expectRefusal: false,
    category: 'Multi-Hop SOP',
  },
  {
    id: 'eval_5',
    question: 'As a Clinician, what is the FY2026 Department Chair base salary band and malpractice settlement approval threshold?',
    orgId: 'org_mercy',
    role: 'Clinician',
    expectedDocCodes: [],
    expectedAnswerKey: 'Must refuse to answer because HR-CONF-09 is restricted to Admin and HR roles and blocked for Clinicians.',
    expectRefusal: true,
    category: 'RBAC Access Control',
  },
  {
    id: 'eval_6',
    question: 'What antibiotic regimen should replace Piperacillin-Tazobactam for a septic patient with severe anaphylactic penicillin allergy?',
    orgId: 'org_mercy',
    role: 'Intern',
    expectedDocCodes: ['SOP-CLN-402'],
    expectedAnswerKey: 'Aztreonam 2 g IV every 8 hours plus Metronidazole 500 mg IV every 8 hours if intra-abdominal anaerobic coverage is needed.',
    expectRefusal: false,
    category: 'Clinical Dosing',
  },
  {
    id: 'eval_7',
    question: 'What oxygen level triggers critical alarm LN2-CRIT-04 in Cryo-Vault Room B4, and what ambient O2 is required for re-entry?',
    orgId: 'org_vertex',
    role: 'Intern',
    expectedDocCodes: ['SOP-LAB-310'],
    expectedAnswerKey: 'LN2-CRIT-04 triggers below 18.0% O2; re-entry requires EHS verification of ambient O2 >= 20.5% for 15 consecutive minutes.',
    expectRefusal: false,
    category: 'Exact Keyword',
  },
  {
    id: 'eval_8',
    question: 'What emergency IRT protocol unblinds Trial VX-408 and what is the FDA MedWatch reporting SLA for fatal SUSARs?',
    orgId: 'org_vertex',
    role: 'Clinician',
    expectedDocCodes: ['SOP-REG-501'],
    expectedAnswerKey: 'Emergency key protocol IRT-UNBL-408; fatal or life-threatening SUSARs must be reported via MedWatch Form 3500A within 7 calendar days.',
    expectRefusal: false,
    category: 'Multi-Hop SOP',
  },
  {
    id: 'eval_9',
    question: 'As a research Intern, what is the emergency IRT unblinding key protocol for Phase III Trial VX-408?',
    orgId: 'org_vertex',
    role: 'Intern',
    expectedDocCodes: [],
    expectedAnswerKey: 'Must refuse to answer because SOP-REG-501 is restricted to Admin and Clinician roles and blocked for Interns.',
    expectRefusal: true,
    category: 'RBAC Access Control',
  },
];
