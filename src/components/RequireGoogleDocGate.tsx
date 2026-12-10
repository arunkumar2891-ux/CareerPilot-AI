import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { FileText } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { services } from '@/services';
import { hasGoogleDocResumeId } from '@/utils/google';
import { shouldAskForMasterResumeId } from '@/utils/master-resume-prompt';
import { hasUsableMasterResume } from '@/utils/resume-classification';

export function RequireGoogleDocGate() {
  const location = useLocation();
  const navigate = useNavigate();
  const { data: resumes, isFetched: resumesFetched, isError: resumesFailed } = useQuery({
    queryKey: ['resumes', 'corpus'],
    queryFn: () => services.resume.list({ kind: 'corpus' }),
  });
  const { data: settings, isFetched: settingsFetched, isError: settingsFailed } = useQuery({
    queryKey: ['settings'],
    queryFn: () => services.settings.get(),
  });

  const open = shouldAskForMasterResumeId({
    pathname: location.pathname,
    resumesFetched,
    settingsFetched,
    resumesFailed,
    settingsFailed,
    hasMasterResume: hasUsableMasterResume(resumes || []),
    hasStoredResumeId: hasGoogleDocResumeId(settings),
  });

  return (
    <Dialog open={open}>
      <DialogContent
        onPointerDownOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        className="[&>button]:hidden"
      >
        <DialogHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
            <FileText className="h-5 w-5 text-primary" />
          </div>
          <DialogTitle>Master resume required</DialogTitle>
          <DialogDescription>
            Add a master resume before job search, workflows, or resume tailoring.
            Sync a Google Doc, upload a PDF/DOCX/MD file, or paste the text on the Corpus page.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={() => navigate('/corpus')}>
            Add master resume
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
