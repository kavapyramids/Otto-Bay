import MyFeedback from '../../components/MyFeedback.tsx'
import Feedback from '../Feedback.tsx'
import Section from './Section.tsx'

/** Feedback: the send form, with your own feedback and its replies under it. */
export default function FeedbackPage() {
  return (
    <div className="space-y-4">
      <Feedback />
      <Section id="my-feedback" title="My feedback">
        <MyFeedback />
      </Section>
    </div>
  )
}
