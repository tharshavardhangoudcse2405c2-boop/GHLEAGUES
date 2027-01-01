import { doc, setDoc } from 'firebase/firestore';
import { CheckCircle2, Mail, MessageSquare, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { PublicLayout } from '../components/PublicLayout';
import { OperationType, db, handleFirestoreError, makeSafeId } from '../lib/firebase';

export function ContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2 || !email.includes('@') || subject.trim().length < 2 || message.trim().length < 5) {
      setError('Please complete all fields with valid contact information.');
      return;
    }
    setSubmitting(true);
    const id = makeSafeId('msg');
    try {
      await setDoc(doc(db, 'contactMessages', id), {
        name: name.trim().slice(0, 80),
        email: email.trim().slice(0, 160),
        subject: subject.trim().slice(0, 140),
        message: message.trim().slice(0, 2000),
        status: 'Open',
        createdAt: new Date().toISOString(),
      });
      setSent(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `contactMessages/${id}`);
      } catch {
        setError('Unable to send your message right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <section className="max-w-[1120px] mx-auto px-6 py-12 space-y-16">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
          <div>
            <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#F5F5F7] mb-4">
              About GH LEAGUES & Support
            </h1>
            <p className="text-sm text-[#D4D4D8] leading-relaxed mb-6">
              GH LEAGUES organizes competitive Free Fire squad tournaments across India with transparent scoring formulas, verified player rosters, private custom room distribution, and authorized prize payouts.
            </p>
            <div className="space-y-4 text-sm text-[#A1A1AA]">
              <div className="flex items-start gap-3">
                <Mail className="w-5 h-5 text-[#F5B82E] shrink-0 mt-0.5" />
                <div>
                  <div className="text-[#F5F5F7] font-semibold">Official Support</div>
                  <div>Submit a ticket using the form or reach out on Discord and WhatsApp.</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <MessageSquare className="w-5 h-5 text-[#F5B82E] shrink-0 mt-0.5" />
                <div>
                  <div className="text-[#F5F5F7] font-semibold">Dispute & Match Review</div>
                  <div>Include Tournament Name, Match Number, and Team ID for faster scoring review.</div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 sm:p-8">
            <h2 className="font-display text-2xl font-bold text-[#F5F5F7] mb-5">Send a Message</h2>
            {sent ? (
              <div className="py-10 text-center space-y-3">
                <CheckCircle2 className="w-10 h-10 text-[#F5B82E] mx-auto" />
                <div className="font-semibold text-[#F5F5F7]">Message received</div>
                <p className="text-sm text-[#A1A1AA]">Our tournament staff will reply via email.</p>
                <button
                  type="button"
                  onClick={() => setSent(false)}
                  className="mt-2 px-4 py-2 text-xs font-medium border border-[#27272F] rounded-lg hover:border-[#F5B82E]"
                >
                  Send another message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {error && <div className="p-3 rounded-lg bg-[#DC2626]/15 text-[#FCA5A5] text-xs">{error}</div>}
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1.5">Full Name</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
                    placeholder="Your name"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1.5">Email Address</label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
                    placeholder="you@example.com"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1.5">Subject</label>
                  <input
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
                    placeholder="Registration, payment, or match inquiry"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1.5">Message</label>
                  <textarea
                    required
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none resize-none"
                    placeholder="Describe your question or issue..."
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] disabled:opacity-50"
                >
                  <Send className="w-4 h-4" /> {submitting ? 'Sending...' : 'Send Message'}
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Policies */}
        <div id="policies" className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-8 border-t border-[#27272F]">
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6">
            <h3 className="font-display text-2xl font-bold text-[#F5F5F7] mb-2">Tournament Rules</h3>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">
              Only registered Free Fire UIDs may join the custom lobby. Emulators, scripts, teaming, or unauthorized substitutions lead to immediate disqualification without refund.
            </p>
          </div>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6">
            <h3 className="font-display text-2xl font-bold text-[#F5F5F7] mb-2">Refund Policy</h3>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">
              Entry fees are refunded in full if a tournament is cancelled by GH LEAGUES. Approved refunds are processed manually to the original UPI ID after admin verification.
            </p>
          </div>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6">
            <h3 className="font-display text-2xl font-bold text-[#F5F5F7] mb-2">Privacy Policy</h3>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">
              Personal contact details (email and phone) and payment records are strictly private and visible only to the account owner and authorized tournament administrators.
            </p>
          </div>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6">
            <h3 className="font-display text-2xl font-bold text-[#F5F5F7] mb-2">Terms & Conditions</h3>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">
              Final match standings and prize disbursements are subject to official anti-cheat review and verification of winning squad captains by GH LEAGUES administrators.
            </p>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
