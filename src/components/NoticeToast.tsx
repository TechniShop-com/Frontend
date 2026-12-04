import React from 'react';
import { Check } from 'lucide-react';

export const NoticeToast: React.FC<{ message: string | null }> = ({ message }) => (
  <div role="status" aria-live="polite">
    {message && (
      <div className="fixed bottom-6 right-6 z-50 max-w-[calc(100vw-3rem)] bg-purple-600 text-white px-6 py-3 rounded-2xl shadow-2xl font-black text-xs flex items-center space-x-2 anim-wiggle">
        <Check className="w-5 h-5 text-yellow-300 shrink-0" />
        <span>{message}</span>
      </div>
    )}
  </div>
);

export default NoticeToast;
