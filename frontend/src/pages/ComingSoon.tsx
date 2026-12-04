import { Card, PageHeader } from '../components/ui'

export default function ComingSoon({ title, task }: { title: string; task?: string }) {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <p className="text-body text-ink-muted">{task ? `This screen arrives in ${task} of the plan.` : 'There is no page at this address.'}</p>
      </Card>
    </>
  )
}
