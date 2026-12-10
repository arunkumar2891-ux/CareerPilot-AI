import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  User, Bell, Palette, Key, Sun, Moon, Check, Briefcase, Shield, X, Menu, Loader2,
} from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { ErrorState } from '@/components/shared/ErrorState';
import { FadeIn } from '@/components/motion';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useUIStore, useAuthStore } from '@/store';
import { services } from '@/services';
import { supabase } from '@/lib/supabase';
import { JOB_POSTED_WITHIN_OPTIONS, DEFAULT_JOB_POSTED_WITHIN } from '@/constants';
import { parseGoogleDocFileId, parseGoogleDriveFolderId, googleDocResumeFileId, googleDriveFolderId } from '@/utils/google';
import { normalizeJobSearchRoles, MAX_SEARCH_ROLES } from '@/utils/job-search-roles';
import { invalidateAll } from '@/utils/query-keys';
import { formatDateTime } from '@/utils';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

/**
 * Single source of order and labels for the settings tabs.
 *
 * The first two render inline on mobile; everything after index 1 collapses into
 * the overflow menu. Reordering here changes which tabs stay visible.
 */
const SETTINGS_TABS = [
  { value: 'profile', label: 'Profile', icon: User },
  { value: 'jobsearch', label: 'Job Search', icon: Briefcase },
  { value: 'appearance', label: 'Appearance', icon: Palette },
  { value: 'notifications', label: 'Notifications', icon: Bell },
  { value: 'api', label: 'API Keys', icon: Key },
  { value: 'account', label: 'Account', icon: Shield },
] as const;

export function SettingsPage() {
  const { theme, toggleTheme } = useUIStore();
  const user = useAuthStore((s) => s.user);
  const qc = useQueryClient();
  const [name, setName] = useState(user?.fullName || '');
  const [title, setTitle] = useState(user?.title || '');
  const [email] = useState(user?.email || '');
  const [jobQuery, setJobQuery] = useState('AI Product Manager');
  const [jobRoles, setJobRoles] = useState<string[]>(['AI Product Manager']);
  const [roleDraft, setRoleDraft] = useState('');
  const [jobLocation, setJobLocation] = useState('San Francisco, CA');
  const [alsoSearchIndiaRemote, setAlsoSearchIndiaRemote] = useState(false);
  const [maxJobs, setMaxJobs] = useState('5');
  const [minMatchScore, setMinMatchScore] = useState('80');
  const [postedWithin, setPostedWithin] = useState(DEFAULT_JOB_POSTED_WITHIN);
  const [resumeFileId, setResumeFileId] = useState('');
  const [driveFolderId, setDriveFolderId] = useState('');
  const [pdfTemplate, setPdfTemplate] = useState('classic');
  const [notifyEmail, setNotifyEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [github, setGithub] = useState('');
  const [startDate, setStartDate] = useState('');
  const [education, setEducation] = useState('');

  const [searchParams, setSearchParams] = useSearchParams();
  const settingsTab = searchParams.get('tab') || 'profile';
  /* Shared by the TabsList and the mobile overflow menu so both stay in sync
     with the `?tab=` URL param. */
  const setSettingsTab = (value: string) => {
    if (value === 'profile') setSearchParams({});
    else setSearchParams({ tab: value });
  };
  /* The tab currently in the overflow menu, if any — used to label the trigger
     so the user can tell which hidden section they are on. */
  const overflowActive = SETTINGS_TABS.slice(2).find((t) => t.value === settingsTab);

  const {
    data: settings,
    isPending: settingsPending,
    isError: settingsFailed,
    error: settingsError,
    refetch: refetchSettings,
  } = useQuery({ queryKey: ['settings'], queryFn: () => services.settings.get() });

  /* The daily run's on/off state lives on the automation row, not in settings,
     so it is fetched separately and applied immediately on change rather than
     waiting for a Save button — a control that gates whether an automated run
     happens should not sit in a pending-edit state. */
  const {
    data: dailyAutomation,
    isLoading: dailyLoading,
    error: dailyError,
    refetch: refetchDaily,
  } = useQuery({
    queryKey: ['daily-job-search-automation'],
    queryFn: () => services.automation.dailyJobSearch(),
  });
  const dailyEnabled = dailyAutomation?.status === 'active';
  const [dailyPending, setDailyPending] = useState(false);

  const setDailyEnabled = async (next: boolean) => {
    setDailyPending(true);
    try {
      await services.automation.setDailyJobSearchEnabled(next);
      await qc.invalidateQueries({ queryKey: ['daily-job-search-automation'] });
      invalidateAll(qc, ['automations', 'workflows']);
      toast.success(next ? 'Daily job search resumed' : 'Daily job search paused — no scheduled runs will start');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not change the daily schedule');
    } finally {
      setDailyPending(false);
    }
  };

  const [appliedSettings, setAppliedSettings] = useState<Record<string, unknown> | null>(null);
  if (settings && settings !== appliedSettings) {
    setAppliedSettings(settings);
    const js = settings.jobSearch as Record<string, unknown> | undefined;
    const notif = settings.notifications as Record<string, string> | undefined;
    const roles = normalizeJobSearchRoles(js?.roles, js?.query);
    if (roles.length) {
      setJobRoles(roles);
      setJobQuery(roles[0]);
    }
    if (js?.location) setJobLocation(String(js.location));
    setAlsoSearchIndiaRemote(js?.alsoSearchIndiaRemote === true || js?.alsoSearchIndiaRemote === 'true');
    if (js?.maxJobs) setMaxJobs(String(js.maxJobs));
    if (js?.minMatchScore !== undefined && js?.minMatchScore !== null && js?.minMatchScore !== '') {
      setMinMatchScore(String(js.minMatchScore));
    } else setMinMatchScore('80');
    if (js?.postedWithin) setPostedWithin(String(js.postedWithin));
    else setPostedWithin(DEFAULT_JOB_POSTED_WITHIN);
    setResumeFileId(googleDocResumeFileId(settings));
    setDriveFolderId(googleDriveFolderId(settings));
    setPdfTemplate(js?.pdfTemplate ? String(js.pdfTemplate) : 'classic');
    if (notif?.email) setNotifyEmail(notif.email);
    const contact = settings.contact as Record<string, string> | undefined;
    if (contact?.phone) setPhone(contact.phone);
    if (contact?.location) setLocation(contact.location);
    if (contact?.linkedin) setLinkedin(contact.linkedin);
    if (contact?.github) setGithub(contact.github);
    if (contact?.startDate) setStartDate(contact.startDate);
    if (contact?.education) setEducation(contact.education);
  }

  const saveProfile = async () => {
    await services.user.updateProfile({ fullName: name, title });
    await services.settings.update({
      contact: { phone, location, linkedin, github, startDate, education, email: user?.email || email },
    });
    await services.settings.applyContactToSeededResumes();
    qc.invalidateQueries({ queryKey: ['profile'] });
    qc.invalidateQueries({ queryKey: ['settings'] });
    qc.invalidateQueries({ queryKey: ['resumes'] });
    toast.success('Profile and contact saved — master resume header updated');
  };

  const saveContact = async () => {
    await services.settings.update({
      contact: { phone, location, linkedin, github, startDate, education, email: user?.email || email },
    });
    await services.settings.applyContactToSeededResumes();
    toast.success('Contact written into the master resume');
    qc.invalidateQueries({ queryKey: ['settings'] });
    qc.invalidateQueries({ queryKey: ['resumes'] });
  };

  const rolesAtCap = jobRoles.length >= MAX_SEARCH_ROLES;

  const addRole = () => {
    if (rolesAtCap) {
      toast.error(`You can search up to ${MAX_SEARCH_ROLES} roles per day`);
      setRoleDraft('');
      return;
    }
    const next = normalizeJobSearchRoles([...jobRoles, roleDraft]);
    if (!next.length || next.length === jobRoles.length) {
      setRoleDraft('');
      return;
    }
    setJobRoles(next);
    setJobQuery(next[0]);
    setRoleDraft('');
  };

  const removeRole = (role: string) => {
    const next = jobRoles.filter((item) => item !== role);
    setJobRoles(next);
    setJobQuery(next[0] || '');
  };

  const saveJobSearch = async () => {
    const roles = normalizeJobSearchRoles(jobRoles, roleDraft || jobQuery);
    if (!roles.length) {
      toast.error('Add at least one search role');
      return;
    }
    setJobRoles(roles);
    setJobQuery(roles[0]);
    const parsedResumeId = parseGoogleDocFileId(resumeFileId);
    const parsedFolderId = parseGoogleDriveFolderId(driveFolderId);
    setResumeFileId(parsedResumeId);
    setDriveFolderId(parsedFolderId);
    const previousJobSearch = (settings?.jobSearch as Record<string, unknown> | undefined) || {};
    const previousId = googleDocResumeFileId(settings);
    const fileIdChanged = Boolean(parsedResumeId) && parsedResumeId !== previousId;
    await services.settings.update({
      jobSearch: {
        ...previousJobSearch,
        query: roles[0],
        roles,
        location: jobLocation,
        alsoSearchIndiaRemote,
        maxJobs,
        minMatchScore,
        postedWithin,
        resumeFileId: parsedResumeId,
        driveFolderId: parsedFolderId,
        pdfTemplate,
      },
      notifications: { email: notifyEmail },
      userEmail: notifyEmail,
    });
    const fileId = parsedResumeId;
    if (fileId) {
      try {
        await services.resume.syncGoogleDocCorpus({ fileId });
        qc.invalidateQueries({ queryKey: ['resumes'] });
        qc.invalidateQueries({ queryKey: ['knowledge-collections'] });
        qc.invalidateQueries({ queryKey: ['settings'] });
        toast.success(
          fileIdChanged
            ? 'Job search saved — Google Doc synced to your master resume'
            : 'Job search saved — Google Doc synced',
        );
        return;
      } catch (err) {
        toast.error(
          `${err instanceof Error ? err.message : 'Google Doc sync failed — check Integrations'} Job search settings were still saved.`,
        );
        return;
      }
    }
    toast.success('Job search settings saved');
  };

  return (
    <div className="space-y-4 p-4 sm:space-y-6 sm:p-6">
      <PageHeader title="Settings" description="Manage your account, preferences, and configuration" />

      {settingsPending ? (
        <p className="text-sm text-muted-foreground">Loading your saved settings…</p>
      ) : settingsFailed ? (
        <ErrorState
          title="Could not load your settings"
          error={settingsError}
          onRetry={() => void refetchSettings()}
        />
      ) : (
      <FadeIn>
      <Tabs
        value={settingsTab}
        onValueChange={setSettingsTab}
      >
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          {/* Mobile: only the first two tabs stay inline; the rest move into the
              overflow menu below. Six triggers do not fit at 320px, and a
              horizontal scroller hid them behind an easily-missed affordance. */}
          <TabsList className="inline-flex w-max min-w-full sm:min-w-0">
            {SETTINGS_TABS.slice(0, 2).map((t) => (
              <TabsTrigger key={t.value} value={t.value} className="gap-1.5">
                <t.icon className="h-3.5 w-3.5" /> {t.label}
              </TabsTrigger>
            ))}

            {/* From `sm` up there is room for all six, so render the rest inline. */}
            {SETTINGS_TABS.slice(2).map((t) => (
              <TabsTrigger key={t.value} value={t.value} className="hidden gap-1.5 sm:inline-flex">
                <t.icon className="h-3.5 w-3.5" /> {t.label}
              </TabsTrigger>
            ))}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-1 h-7 shrink-0 gap-1.5 px-2 sm:hidden"
                  aria-label="More settings sections"
                >
                  <Menu className="h-3.5 w-3.5" />
                  {/* Name the hidden section when the user is inside one, so the
                      trigger is not the only clue as to where they are. */}
                  {overflowActive ? (
                    <span className="max-w-[7rem] truncate text-xs">{overflowActive.label}</span>
                  ) : (
                    <span className="text-xs">More</span>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {SETTINGS_TABS.slice(2).map((t) => (
                  <DropdownMenuItem
                    key={t.value}
                    onSelect={() => setSettingsTab(t.value)}
                    className="gap-2"
                  >
                    <t.icon className="h-4 w-4" />
                    {t.label}
                    {settingsTab === t.value && <Check className="ml-auto h-3.5 w-3.5" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </TabsList>
        </div>

        <TabsContent value="profile" className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Profile Information</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5"><Label>Full Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
                <div className="space-y-1.5"><Label>Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              </div>
              <div className="space-y-1.5"><Label>Email</Label><Input type="email" value={email} disabled /></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5"><Label>Phone</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 …" /></div>
                <div className="space-y-1.5"><Label>Location</Label><Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="City, State" /></div>
                <div className="space-y-1.5"><Label>LinkedIn URL</Label><Input value={linkedin} onChange={(e) => setLinkedin(e.target.value)} placeholder="https://linkedin.com/in/…" /></div>
                <div className="space-y-1.5"><Label>GitHub URL</Label><Input value={github} onChange={(e) => setGithub(e.target.value)} placeholder="https://github.com/…" /></div>
                <div className="space-y-1.5"><Label htmlFor="current-role-start">Current role start date</Label><Input id="current-role-start" value={startDate} onChange={(e) => setStartDate(e.target.value)} placeholder="e.g. Jan 2021" /></div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="education">Education</Label>
                <Textarea
                  id="education"
                  value={education}
                  onChange={(e) => setEducation(e.target.value)}
                  placeholder={'B.S. in Computer Science\nState University | City'}
                  rows={2}
                />
                <p className="text-xs text-muted-foreground">Fills the <span className="font-mono">[Degree Name]</span> / <span className="font-mono">[University Name]</span> placeholders in your resume. Left blank, those placeholders stay visible rather than being guessed.</p>
              </div>
              <p className="text-xs text-muted-foreground">Save writes these into the master resume header (phone, location, LinkedIn, GitHub, email). Empty fields stay as placeholders.</p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={saveProfile} className="gap-2"><Check className="h-4 w-4" /> Save Profile</Button>
                <Button variant="outline" onClick={saveContact} className="gap-2"><Check className="h-4 w-4" /> Save Contact for Resumes</Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="jobsearch" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Daily Scheduled Run</CardTitle>
              <p className="text-sm text-muted-foreground">Controls whether the pipeline runs automatically each day. Manual runs are unaffected.</p>
            </CardHeader>
            <CardContent>
              {dailyLoading ? (
                <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Checking schedule…
                </div>
              ) : dailyError ? (
                /* A failed fetch must not render the switch: showing it in some
                   default position would state a schedule status we do not know. */
                <ErrorState
                  title="Could not load the daily schedule"
                  error={dailyError}
                  onRetry={() => refetchDaily()}
                  className="py-8"
                />
              ) : !dailyAutomation ? (
                <p className="text-sm text-muted-foreground">
                  The daily pipeline has not been provisioned yet. Reload the app once your master resume is in place and it will appear here.
                </p>
              ) : (
                <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-4">
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor="daily-run-enabled">Run the job search daily</Label>
                    <p className="text-xs text-muted-foreground">
                      {dailyEnabled
                        ? dailyAutomation.nextRun
                          ? `Next run ${formatDateTime(dailyAutomation.nextRun)}.`
                          : 'Active. The next run time is being scheduled.'
                        : 'Paused. No scheduled run will start until you turn this back on.'}
                    </p>
                  </div>
                  <Switch
                    id="daily-run-enabled"
                    className="shrink-0"
                    checked={dailyEnabled}
                    disabled={dailyPending}
                    onCheckedChange={setDailyEnabled}
                  />
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Job Search Pipeline Config</CardTitle>
              <p className="text-sm text-muted-foreground">Used by the built-in Daily Job Search Pipeline (auto-provisioned on login).</p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="job-role-input">Search roles</Label>
                <div className="flex flex-wrap gap-1.5">
                  {jobRoles.map((role) => (
                    <Badge key={role} variant="secondary" className="gap-1 pr-1">
                      {role}
                      <button
                        type="button"
                        className="rounded-sm p-0.5 hover:bg-background/60"
                        aria-label={`Remove ${role}`}
                        onClick={() => removeRole(role)}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="job-role-input"
                    value={roleDraft}
                    onChange={(e) => setRoleDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        addRole();
                      }
                    }}
                    placeholder="Forward Deployed Engineer"
                    disabled={rolesAtCap}
                    aria-describedby="job-role-help"
                  />
                  <Button type="button" variant="outline" onClick={addRole} disabled={rolesAtCap}>Add</Button>
                </div>
                <p id="job-role-help" className="text-xs text-muted-foreground">
                  Up to {MAX_SEARCH_ROLES} roles. Each role runs as its own execution and sends its own summary email — searched in your location, then again as remote-only across India when that option is on (so {MAX_SEARCH_ROLES} roles can mean up to {MAX_SEARCH_ROLES * 2} emails a day). Short aliases like FDE work too. Max jobs below applies per scrape.
                </p>
                {rolesAtCap && (
                  <p role="status" className="text-xs font-medium text-amber-600 dark:text-amber-500">
                    Role limit reached ({MAX_SEARCH_ROLES}). Remove a role to add another.
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="job-location">Location</Label>
                <Input
                  id="job-location"
                  value={jobLocation}
                  onChange={(e) => setJobLocation(e.target.value)}
                  placeholder="San Francisco, CA"
                />
                <p className="text-xs text-muted-foreground">
                  Primary search location. Includes on-site, hybrid, and remote jobs in this place.
                </p>
              </div>
              <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-4">
                <div className="space-y-1">
                  <Label htmlFor="india-remote-search">Also search remote jobs in India</Label>
                  <p className="text-xs text-muted-foreground">
                    Off by default. Each role is searched again as remote-only with location India, in addition to your location above — which doubles the runs and summary emails per day.
                  </p>
                </div>
                <Switch
                  id="india-remote-search"
                  className="shrink-0"
                  checked={alsoSearchIndiaRemote}
                  onCheckedChange={setAlsoSearchIndiaRemote}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Posted within</Label>
                <Select value={postedWithin} onValueChange={setPostedWithin}>
                  <SelectTrigger><SelectValue placeholder="Past 24 hours" /></SelectTrigger>
                  <SelectContent>
                    {JOB_POSTED_WITHIN_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">LinkedIn time filter for each pipeline run. Default is past 24 hours.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="max-jobs-per-role">Max jobs per role</Label>
                <Input
                  id="max-jobs-per-role"
                  value={maxJobs}
                  onChange={(e) => setMaxJobs(e.target.value)}
                  type="number"
                  min={1}
                  max={40}
                />
                <p className="text-xs text-muted-foreground">
                  Caps how many jobs are scored and tailored for each scrape (for example 10 in your location plus 10 India remote, per role).
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="min-match-score">Minimum match score</Label>
                <Input
                  id="min-match-score"
                  value={minMatchScore}
                  onChange={(e) => setMinMatchScore(e.target.value)}
                  type="number"
                  min={0}
                  max={99}
                />
                <p className="text-xs text-muted-foreground">
                  Each job is scored against your master resume before any AI spend. Only jobs scoring
                  <strong> above</strong> this number continue to the ATS Optimizer and get a tailored resume.
                  The rest stay in <strong>Discovered</strong> with their score and are still listed in the
                  summary email — you can generate a resume for them manually. Default is 80.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label>Google Doc Resume ID</Label>
                <Input value={resumeFileId} onChange={(e) => setResumeFileId(e.target.value)} placeholder="docs.google.com/document/d/FILE_ID/edit" />
                <p className="text-xs text-muted-foreground">Paste a Google Docs link (docs.google.com/document/d/…), a Drive file link, or the file ID. Native Docs work best. A Drive PDF or Word file is also accepted. Saving replaces your master resume and career evidence chunks.</p>
              </div>
              <div className="space-y-1.5">
                <Label>Google Drive folder for PDFs</Label>
                <Input
                  value={driveFolderId}
                  onChange={(e) => setDriveFolderId(e.target.value)}
                  placeholder="https://drive.google.com/drive/folders/FOLDER_ID"
                />
                <p className="text-xs text-muted-foreground">
                  Paste a folder link or folder ID — same as the resume Doc field. PDFs are named Company_YourName_Role_ddmmyyyy.pdf. Change anytime and Save.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label>PDF Template</Label>
                <RadioGroup value={pdfTemplate} onValueChange={setPdfTemplate}>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="classic" id="tpl-classic" />
                    <Label htmlFor="tpl-classic" className="font-normal">Classic</Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="modern_single" id="tpl-modern-single" />
                    <Label htmlFor="tpl-modern-single" className="font-normal">Modern Single Column</Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="modern_two_column" id="tpl-modern-two-col" />
                    <Label htmlFor="tpl-modern-two-col" className="font-normal">Modern Two Column</Label>
                  </div>
                </RadioGroup>
                <p className="text-xs text-muted-foreground">
                  LaTeX template used for PDF generation. Classic uses moderncv banking style; Modern Single uses casual style; Modern Two Column uses a custom two-column layout.
                </p>
              </div>
              <p className="text-xs text-muted-foreground">
                Searches all work types (on-site, remote, hybrid) in your location. Tailoring uses your master resume, or a matching role-specific resume when one exists.
              </p>
              <Button onClick={saveJobSearch} className="gap-2"><Check className="h-4 w-4" /> Save Job Search Settings</Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="appearance" className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Theme</CardTitle></CardHeader>
            <CardContent>
              <div className="flex items-center justify-between rounded-lg border border-border p-4">
                <div className="flex items-center gap-3">
                  {theme === 'dark' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
                  <div>
                    <p className="text-sm font-medium">{theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</p>
                  </div>
                </div>
                <Switch checked={theme === 'dark'} onCheckedChange={toggleTheme} />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications" className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Email Notifications</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label>Summary Email</Label>
                <Input type="email" value={notifyEmail} onChange={(e) => setNotifyEmail(e.target.value)} />
                <p className="text-xs text-muted-foreground">
                  Daily summaries are sent from your connected Gmail (Integrations → Connect Google). You can use any recipient address here.
                </p>
              </div>
              <Button onClick={saveJobSearch} className="gap-2"><Check className="h-4 w-4" /> Save</Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="api" className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Server-Side API Keys</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <p>Configure these as Supabase Edge Function secrets (Dashboard → Edge Functions → Secrets):</p>
              <ul className="list-disc space-y-1 pl-5">
                <li><code>APIFY_TOKEN</code> — Apify API token</li>
                <li><code>GEMINI_API_KEY</code> — Google Gemini API key (Copilot / chat; not used for ATS tailoring)</li>
                <li><code>GEMINI_API_KEY_FALLBACK</code> — paid Gemini key used for ATS tailoring, then Groq, then the source resume</li>
                <li><code>GEMINI_MODEL</code> — optional; defaults to <code>gemini-3.6-flash</code></li>
                <li><code>GROQ_API_KEY</code> — Groq API key (ATS fallback after paid Gemini; chat uses Groq only when <code>AI_FORCE_GROQ=true</code>)</li>
                <li><code>GROQ_MODEL</code> — optional; defaults to <code>openai/gpt-oss-120b</code></li>
                <li><code>AI_TIMEOUT_MS</code> — optional chat timeout; default 30000</li>
                <li><code>AI_ATS_TIMEOUT_MS</code> — optional ATS timeout; default 40000 (keep total under 150s edge limit)</li>
                <li><code>AI_FORCE_GROQ</code> — set to <code>true</code> to use Groq after Gemini on chat. ATS already uses Groq when this key is set</li>
                <li><code>AI_MAX_RETRIES</code> — optional; only used when <code>AI_GEMINI_RETRY_ENABLED=true</code></li>
                <li><code>AI_GEMINI_RETRY_ENABLED</code> — optional; default off — one Gemini attempt per key, then next provider</li>
                <li><code>GOOGLE_CLIENT_ID</code> / <code>GOOGLE_CLIENT_SECRET</code> — Google OAuth (Drive, Doc sync, Gmail summaries, auto-apply)</li>
                <li><code>SUPABASE_SERVICE_ROLE_KEY</code> — Service role key</li>
                <li><code>WORKFLOW_SCHEDULER_SECRET</code> — Cron auth token</li>
              </ul>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="account" className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Your Account</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-border p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium">{user?.fullName || 'User'}</p>
                    <p className="text-xs text-muted-foreground">{user?.email}</p>
                  </div>
                  <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary capitalize">{user?.plan || 'free'} plan</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Change Password</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">Send a password reset link to your email address.</p>
              <Button
                variant="outline"
                onClick={async () => {
                  if (!user?.email) return;
                  const { error } = await supabase.auth.resetPasswordForEmail(user.email);
                  if (error) toast.error(error.message);
                  else toast.success('Password reset link sent to ' + user.email);
                }}
              >
                Send Reset Link
              </Button>
            </CardContent>
          </Card>

          <Card className="border-destructive/30">
            <CardHeader><CardTitle className="text-base text-destructive">Danger Zone</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-destructive/20 p-4">
                <div>
                  <p className="text-sm font-medium">Sign Out of All Devices</p>
                  <p className="text-xs text-muted-foreground">Invalidate all active sessions.</p>
                </div>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={async () => {
                    await supabase.auth.signOut({ scope: 'global' });
                    toast.success('Signed out everywhere');
                    window.location.href = '/auth';
                  }}
                >
                  Sign Out All
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      </FadeIn>
      )}
    </div>
  );
}
