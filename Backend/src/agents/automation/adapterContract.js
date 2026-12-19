/**
 * ATS Adapter Contract (Documentation Only — No Runtime Code)
 *
 * Each adapter module under `Backend/src/agents/automation/adapters/` exports:
 *
 * - `name`: string (e.g., "greenhouse", "lever", "workday", "generic", "ashby", "smartrecruiters")
 * - `supported`: boolean (false for honest stubs that always require manual action)
 * - `detect(page)`: Promise<boolean> | boolean — returns whether this adapter can handle the page
 * - `fillForm(page, applicationDraft, artifacts)`: Promise<{
 *       filled: string[],
 *       unfilled: string[],
 *       errors: string[],
 *       manualActionRequired?: boolean,
 *       reason?: string
 *   }>
 *   Fills visible fields from `applicationDraft.formFieldMapping` and uploads
 *   `artifacts.tailoredResumePdf` (Buffer). Must NEVER click submit.
 * - `findSubmissionButton(page)`: Promise<Locator | null> — returns Playwright Locator
 *   for the submit button, or null if not found (never throws if missing).
 */
