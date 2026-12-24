import React, { useState } from 'react';
import { Check, ChevronUp } from 'lucide-react';
import { PageView } from '../../types';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import { AmazonLogo } from './AmazonLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { LanguageSwitcher } from '../navigation/LanguageSwitcher';
import { ENABLE_ORDER_TRACKING } from '../../config/commerce';

interface FooterProps {
  onNavigate: (page: PageView, params?: { category?: string }) => void;
  darkMode?: boolean;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate, darkMode = false }) => {
  const { showToast } = useToast();
  const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes('@')) {
      showToast('Please enter a valid email address', 'error');
      return;
    }
    setSubscribed(true);
    showToast('Subscribed! Welcome to Shopcart updates.', 'success');
    setEmail('');
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer
      className={`${
        darkMode
          ? 'mt-0 border-t border-white/10 bg-[#060608]'
          : 'mt-8 sm:mt-12 border-t border-slate-200'
      } text-white font-sans w-full max-w-full overflow-x-hidden`}
    >
      {/* Back to top button */}
      <button
        onClick={scrollToTop}
        className={`w-full py-3 ${
          darkMode
            ? 'bg-[#0E0E11] hover:bg-[#18181C] border-b border-white/10 text-[#A6A6A6] hover:text-[#F28C28]'
            : 'bg-slate-800 hover:bg-slate-700 border-b border-slate-700 text-slate-200 hover:text-white'
        } text-center text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer`}
        aria-label={t.common.backToTop}
      >
        <ChevronUp className={`w-4 h-4 ${darkMode ? 'text-[#F28C28]' : 'text-slate-300'}`} />
        <span>{t.common.backToTop}</span>
      </button>

      {/* Main Multi-Column Links Section */}
      <div className="bg-slate-900 border-b border-slate-800 text-slate-300">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-8 sm:py-12">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-5 sm:gap-8 text-xs leading-relaxed">
            {/* Column 1 */}
            <div>
              <h4 className="font-bold text-white text-sm mb-3">{t.footer.getToKnowUs}</h4>
              <ul className="space-y-2 text-slate-300">
                <li>
                  <button onClick={() => onNavigate('home')} className="hover:text-white hover:underline transition-colors text-left cursor-pointer">
                    {t.footer.aboutShopCart}
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('shop')} className="hover:text-white hover:underline transition-colors text-left cursor-pointer">
                    Shop All Products
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('categories')} className="hover:text-white hover:underline transition-colors text-left cursor-pointer">
                    Browse Categories
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('play')} className="hover:text-white hover:underline transition-colors text-left cursor-pointer">
                    Product Videos
                  </button>
                </li>
              </ul>
            </div>

            {/* Column 2 */}
            <div>
              <h4 className="font-bold text-white text-sm mb-3">{t.footer.connectWithUs}</h4>
              <ul className="space-y-2 text-slate-300">
                <li>
                  <a
                    href="https://wa.me/918547515968"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white hover:underline transition-colors text-left cursor-pointer"
                  >
                    WhatsApp Order Desk
                  </a>
                </li>
                <li>
                  <button onClick={() => onNavigate('contact')} className="hover:text-white hover:underline transition-colors text-left cursor-pointer">
                    Contact Support
                  </button>
                </li>
                <li className="pt-2">
                  <span className="text-[11px] text-slate-400">{t.footer.newsletter}:</span>
                  {subscribed ? (
                    <div className="flex items-center gap-1 text-amber-200 text-[11px] font-medium mt-1">
                      <Check className="w-3.5 h-3.5" /> {t.footer.subscribed}
                    </div>
                  ) : (
                    <form onSubmit={handleSubscribe} className="flex gap-1.5 mt-1.5">
                      <input
                        type="email"
                        placeholder="Email address"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-950 text-white placeholder:text-slate-500 border border-slate-700 rounded-md text-xs focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 bg-[#e58400] hover:bg-[#c76f00] text-white rounded-md text-xs font-bold shrink-0 transition-colors cursor-pointer"
                      >
                        {t.footer.join}
                      </button>
                    </form>
                  )}
                </li>
              </ul>
            </div>

            {/* Column 3 */}
            <div>
              <h4 className="font-bold text-white text-sm mb-3">{t.footer.makeMoneyWithUs}</h4>
              <ul className="space-y-2 text-slate-300">
                <li>
                  <button onClick={() => onNavigate('contact')} className="hover:text-white hover:underline transition-colors text-left cursor-pointer text-amber-300 font-semibold">
                    Partner with Shopcart
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('contact')} className="hover:text-white hover:underline transition-colors text-left cursor-pointer">
                    Merchant Onboarding Guide
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('contact')} className="hover:text-white hover:underline transition-colors text-left cursor-pointer">
                    Bulk &amp; Wholesale Orders
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('contact')} className="hover:text-white hover:underline transition-colors text-left cursor-pointer">
                    Fulfilment by Shopcart
                  </button>
                </li>
              </ul>
            </div>

            {/* Column 4 */}
            <div>
              <h4 className="font-bold text-white text-sm mb-3">{t.footer.letUsHelpYou}</h4>
              <ul className="space-y-2 text-slate-300">
                <li>
                  <button onClick={() => onNavigate('account')} className="hover:text-white hover:underline transition-colors text-left cursor-pointer">
                    Your Account
                  </button>
                </li>
                {ENABLE_ORDER_TRACKING && (
                  <li>
                    <button onClick={() => onNavigate('track-order')} className="hover:text-white hover:underline transition-colors text-left cursor-pointer">
                      Track Your Order
                    </button>
                  </li>
                )}
                <li>
                  <button onClick={() => onNavigate('account')} className="hover:text-white hover:underline transition-colors text-left cursor-pointer">
                    Saved Delivery Addresses
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('contact')} className="hover:text-white hover:underline transition-colors text-left cursor-pointer">
                    Help &amp; Customer Service
                  </button>
                </li>
                <li className="pt-2 border-t border-slate-800 text-[11px] space-y-1 text-slate-300">
                  <p className="text-white font-semibold">{t.footer.supportDesk}:</p>
                  <p>
                    <a href="tel:+918547515968" className="hover:text-amber-300 text-white font-mono">
                      +91 8547515968
                    </a>
                  </p>
                  <p className="text-[10px] text-slate-400">{t.footer.hoursLabel}: 9:00 AM – 10:00 PM</p>
                  <p>
                    <a href="mailto:basithmm08@gmail.com" className="hover:text-white text-slate-300">
                      basithmm08@gmail.com
                    </a>
                  </p>
                  <p className="text-[10px] text-slate-400">Kondotty, Malappuram, Kerala</p>
                </li>
              </ul>
            </div>
          </div>

          {/* Logo & Country/Language row */}
          <div className="mt-10 pt-8 border-t border-slate-800 flex flex-wrap items-center justify-center gap-6 text-xs text-slate-300">
            <div onClick={() => onNavigate('home')} className="cursor-pointer" title="Go to Home">
              <AmazonLogo variant="light" className="h-7 w-auto" />
            </div>

            <div className="flex items-center gap-3 flex-wrap justify-center">
              <LanguageSwitcher variant="footer" />
              <div className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-700 bg-slate-800/80 rounded-md text-xs text-white">
                <span>IN</span>
                <span>India (₹ INR)</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-footer */}
      <div className="bg-slate-950 text-slate-400 pt-5 pb-20 md:py-6 text-[11px]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-slate-400">
            <div className="flex flex-wrap items-center justify-center gap-3">
              <PWAInstallButton variant="footer" className="text-slate-300 hover:text-white" />
              <span>·</span>
              <button onClick={() => showToast('Conditions of Use: All orders are subject to Shopcart standard customer terms.', 'info')} className="hover:text-white hover:underline cursor-pointer">
                Conditions of Use &amp; Sale
              </button>
              <span>·</span>
              <button onClick={() => showToast('Privacy Notice: Your personal information is protected and never sold.', 'info')} className="hover:text-white hover:underline cursor-pointer">
                Privacy Notice
              </button>
            </div>
            <p className="text-slate-400">{t.footer.copyright}</p>
          </div>
        </div>
      </div>
    </footer>
  );
};
