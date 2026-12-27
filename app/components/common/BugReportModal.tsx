import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineXMark } from 'react-icons/hi2';
import { FaGithub } from 'react-icons/fa';
import { useLoaderData } from 'react-router';
import { Button } from '~/components/ui/Button';
import { useDialogKeys } from '~/hooks/useDialogKeys';
import { IconButton } from '~/components/ui/IconButton';

interface BugReportModalProps {
  onClose: () => void;
  issuesURL: string;
}

export default function BugReportModal({ onClose, issuesURL }: BugReportModalProps) {
  const { t } = useTranslation('common');
  const { t: t_ui } = useTranslation('ui');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const data = useLoaderData<{ env?: { VITE_WEB3FORMS_ACCESS_KEY?: string } }>();

  const feedbackTypes = [
    { value: 'bug', label: t('bugReport.typeBug') },
    { value: 'suggestion', label: t('bugReport.typeSuggestion') },
    { value: 'translation', label: t('bugReport.typeTranslation') },
  ];

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, []);

  useDialogKeys(true, onClose);

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setStatus('submitting');

    const form = e.currentTarget;
    const formData = new FormData(form);

    const env: Record<string, string | undefined> = data?.env || import.meta.env;
    formData.append('access_key', env.VITE_WEB3FORMS_ACCESS_KEY || 'YOUR_ACCESS_KEY_HERE');
    const type = formData.get('type');
    const typeLabel = feedbackTypes.find((option) => option.value === type)?.label ?? t('bugReport.title');
    const title = formData.get('title');
    formData.append('subject', `[Feedback] ${typeLabel} - ${typeof title === 'string' ? title : ''}`);
    formData.append('from_name', 'Web Feedback Form');
    formData.append('URL', window.location.href);

    try {
      // const response = await fetch('/submit', {
      const response = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        setStatus('success');
        form.reset();
      } else {
        throw new Error('Submit failed');
      }
    } catch (error) {
      console.error(error);
      setStatus('error');
    }
  };

  const modalContent = (
    <div className="fixed inset-0 z-9999 flex items-center justify-center bg-black/40 p-4 transition-opacity">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-lg rounded-lg shadow-lg flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-3 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
          <h2 className="text-base font-semibold text-neutral-800 dark:text-neutral-100">{t('bugReport.title')}</h2>
          <IconButton onClick={onClose} label={t('bugReport.close')} size="md" className="-my-1">
            <HiOutlineXMark className="text-xl" />
          </IconButton>
        </div>

        <div className="p-5 overflow-y-auto">
          {status === 'success' ? (
            <div className="text-center py-6">
              <h3 className="text-base font-semibold text-neutral-800 dark:text-neutral-100 mb-2">{t('bugReport.successTitle')}</h3>
              <p className="text-neutral-500 dark:text-neutral-400 text-sm mb-5">{t('bugReport.successDesc')}</p>
              <Button onClick={onClose} variant="primary" size="md">
                {t('bugReport.close')}
              </Button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
              <div className="flex flex-wrap gap-x-4 gap-y-2 mb-1">
                {feedbackTypes.map(({ value, label }) => (
                  <label key={value} className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="type" value={value} defaultChecked={value === 'bug'} className="shrink-0 text-blue-600 focus:ring-blue-500" />
                    <span className="text-sm text-neutral-700 dark:text-neutral-300">{label}</span>
                  </label>
                ))}
              </div>
              {/* Title input */}
              <div>
                <input
                  type="text"
                  name="title"
                  required
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-shadow"
                  placeholder={t('bugReport.inputTitle')}
                />
              </div>

              {/* Details input */}
              <div>
                <textarea
                  name="description"
                  required
                  rows={4}
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-shadow resize-y"
                  placeholder={t('bugReport.inputDesc')}
                ></textarea>
              </div>

              {/* Email input */}
              <div>
                <input
                  type="email"
                  name="email"
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-shadow"
                  placeholder={t('bugReport.inputEmail')}
                />
              </div>
              {/* File upload - This is a PRO feature */}
              {/* <div>
                <input
                  type="file"
                  name="attachment"
                  accept="image/png, image/jpeg"
                  className="block w-full text-sm text-neutral-500 dark:text-neutral-400 file:mr-3 file:py-1.5 file:px-3 file:border-0 file:text-sm file:font-medium file:rounded-md file:bg-neutral-100 file:text-neutral-700 hover:file:bg-neutral-200 dark:file:bg-neutral-700 dark:file:text-neutral-200 dark:hover:file:bg-neutral-600 cursor-pointer transition-colors"
                />
              </div> */}

              {status === 'error' && <p className="text-red-500 text-xs mt-1">{t('bugReport.errorMsg')}</p>}

              <Button type="submit" disabled={status === 'submitting'} variant="primary" size="md" className="mt-1 w-full">
                {status === 'submitting' ? t_ui('sending') : t('bugReport.submitBtn')}
              </Button>

              <p className="text-center text-xs text-neutral-400 dark:text-neutral-500 mt-1.5">{t('bugReport.poweredBy')}</p>
            </form>
          )}

          <div className="mt-4 pt-4 border-t border-neutral-200 dark:border-neutral-800">
            <a
              href={issuesURL}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 w-full py-2 bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md text-sm font-medium transition-colors"
            >
              <FaGithub className="text-base" />
              {t('bugReport.githubIssue')}
            </a>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
