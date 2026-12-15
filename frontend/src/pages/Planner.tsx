import { useNavigate } from 'react-router-dom';
import EventPlannerFlow from '../components/EventPlannerFlow';
import { Button } from '@/components/ui/8bit/button';
import { PageHeader } from '@/components/app/PageHeader';
import { APP_CONTAINER_CLASS } from '../data/landingContent';

export default function Planner() {
  const navigate = useNavigate();

  return (
    <div className={`${APP_CONTAINER_CLASS} space-y-6`}>
      <PageHeader
        title="Event Planner"
        subtitle="Build manually from scratch or generate a three-agent draft checked against deterministic budget and schedule rules."
        actions={
          <Button type="button" variant="outline" size="sm" onClick={() => navigate('/events')}>
            Back to events
          </Button>
        }
      />

      <EventPlannerFlow
        variant="page"
        onCancel={() => navigate('/events')}
        onCreated={() => navigate('/dashboard')}
      />
    </div>
  );
}
