import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Logo } from '../components/Logo';
import { hasPasswordIdentityApi, sendPasswordCodeApi, deactivateAccountApi, type DeactivationResult } from '../services/api';
import {
  User,
  Shield,
  Sliders,
  Camera,
  Check,
  AlertCircle,
  X,
  Lock,
  Mail,
  Save,
  Bell,
  Trash2,
  CheckCircle2,
  Eye,
  EyeOff,
  ArrowLeft,
  LogOut,
  MapPin,
  Phone,
  Package,
} from 'lucide-react';

interface AvatarOption {
  id: string;
  name: string;
  gender: 'boy' | 'girl';
  url: string;
}

export const DEFAULT_AVATARS: AvatarOption[] = [
  // 5 Chłopców
  {
    id: 'boy-1',
    name: 'Felix',
    gender: 'boy',
    url: 'https://api.dicebear.com/7.x/adventurer/svg?seed=Felix&backgroundColor=b6e3f4',
  },
  {
    id: 'boy-2',
    name: 'Oliver',
    gender: 'boy',
    url: 'https://api.dicebear.com/7.x/adventurer/svg?seed=Oliver&backgroundColor=c0aede',
  },
  {
    id: 'boy-3',
    name: 'Jack',
    gender: 'boy',
    url: 'https://api.dicebear.com/7.x/adventurer/svg?seed=Jack&backgroundColor=d1d4f9',
  },
  {
    id: 'boy-4',
    name: 'Lucas',
    gender: 'boy',
    url: 'https://api.dicebear.com/7.x/adventurer/svg?seed=Lucas&backgroundColor=b6e3f4',
  },
  {
    id: 'boy-5',
    name: 'Alexander',
    gender: 'boy',
    url: 'https://api.dicebear.com/7.x/adventurer/svg?seed=Alexander&backgroundColor=c0aede',
  },
  // 5 Dziewczyn
  {
    id: 'girl-1',
    name: 'Sophia',
    gender: 'girl',
    url: 'https://api.dicebear.com/7.x/adventurer/svg?seed=Sophia&backgroundColor=ffd5dc',
  },
  {
    id: 'girl-2',
    name: 'Mia',
    gender: 'girl',
    url: 'https://api.dicebear.com/7.x/adventurer/svg?seed=Mia&backgroundColor=ffdfbf',
  },
  {
    id: 'girl-3',
    name: 'Emma',
    gender: 'girl',
    url: 'https://api.dicebear.com/7.x/adventurer/svg?seed=Emma&backgroundColor=ffd5dc',
  },
  {
    id: 'girl-4',
    name: 'Zoe',
    gender: 'girl',
    url: 'https://api.dicebear.com/7.x/adventurer/svg?seed=Zoe&backgroundColor=c0aede',
  },
  {
    id: 'girl-5',
    name: 'Chloe',
    gender: 'girl',
    url: 'https://api.dicebear.com/7.x/adventurer/svg?seed=Chloe&backgroundColor=ffd5dc',
  },
];

type TabType = 'general' | 'security' | 'advanced';

interface ToastNotification {
  show: boolean;
  type: 'success' | 'error';
  message: string;
}

export const SettingsPage: React.FC = () => {
  const { user, isAuthenticated, isAuthLoading, updateProfile, logout } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<TabType>('general');

  // Formularz "Ogólne"
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');

  // Modal wyboru avatara
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [avatarFilter, setAvatarFilter] = useState<'all' | 'boy' | 'girl'>('all');

  // Formularz "Bezpieczeństwo"
  const [currentPassword, setCurrentPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  // Jak potwierdzić zmianę hasła: obecnym hasłem albo kodem z e-maila (konto tylko z Google).
  // Dopóki metoda nie jest znana, formularza nie da się wysłać.
  const [passwordMethod, setPasswordMethod] = useState<'checking' | 'password' | 'emailCode' | 'unknown'>('checking');
  const [passwordMethodAttempt, setPasswordMethodAttempt] = useState(0);
  const [passwordCode, setPasswordCode] = useState('');
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [isCodeSent, setIsCodeSent] = useState(false);

  useEffect(() => {
    if (activeTab !== 'security' || !isAuthenticated) return;
    let cancelled = false;
    setPasswordMethod('checking');
    hasPasswordIdentityApi()
      .then((result) => { if (!cancelled) setPasswordMethod(result ? 'password' : 'emailCode'); })
      // Nie zgadujemy: konto bez hasła nie mogłoby podać „obecnego hasła”.
      .catch(() => { if (!cancelled) setPasswordMethod('unknown'); });
    return () => { cancelled = true; };
  }, [activeTab, isAuthenticated, passwordMethodAttempt]);

  // Formularz "Zaawansowane" (Preferencje)
  const [defaultLocker, setDefaultLocker] = useState(() => localStorage.getItem('techni_pref_locker') || '');
  const [phone, setPhone] = useState(() => localStorage.getItem('techni_pref_phone') || '');
  const [notifyOrders, setNotifyOrders] = useState(true);
  const [notifyPromos, setNotifyPromos] = useState(true);
  const [isSavingAdvanced, setIsSavingAdvanced] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  // Stan zapisu i powiadomień
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState<ToastNotification>({
    show: false,
    type: 'success',
    message: '',
  });

  // Ref do wysuwanego okienka avatara
  const avatarPickerRef = useRef<HTMLDivElement>(null);

  // Przekieruj jeśli użytkownik nie jest zalogowany
  useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) {
      navigate('/login');
    }
  }, [isAuthLoading, isAuthenticated, navigate]);

  // Zamykanie okienka po kliknięciu poza nim
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (avatarPickerRef.current && !avatarPickerRef.current.contains(e.target as Node)) {
        setIsAvatarModalOpen(false);
      }
    };
    if (isAvatarModalOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isAvatarModalOpen]);

  // Wypełnij formularz danymi aktualnego użytkownika. Formularz jest nadpisywany tylko
  // wtedy, gdy nie ma niezapisanych zmian (albo zmienił się użytkownik) — odświeżenie
  // sesji w tle nie kasuje tego, co ktoś właśnie wpisuje.
  const loadedProfileRef = useRef<{ id: string; firstName: string; lastName: string; email: string; avatarUrl: string } | null>(null);
  const formRef = useRef({ firstName, lastName, email, avatarUrl });
  formRef.current = { firstName, lastName, email, avatarUrl };
  useEffect(() => {
    if (!user) return;
    const parts = (user.name || '').trim().split(' ');
    const next = {
      id: user.id,
      firstName: parts[0] || '',
      lastName: parts.slice(1).join(' ') || '',
      email: user.email || '',
      avatarUrl: user.avatarUrl || DEFAULT_AVATARS[0].url,
    };
    const loaded = loadedProfileRef.current;
    const form = formRef.current;
    const isPristine =
      !loaded ||
      loaded.id !== user.id ||
      (form.firstName === loaded.firstName &&
        form.lastName === loaded.lastName &&
        form.email === loaded.email &&
        form.avatarUrl === loaded.avatarUrl);
    loadedProfileRef.current = next;
    if (!isPristine) return;
    setFirstName(next.firstName);
    setLastName(next.lastName);
    setEmail(next.email);
    setAvatarUrl(next.avatarUrl);
  }, [user]);

  // Pomocnicza funkcja do wyświetlania animowanego toasta od góry
  const toastTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(toastTimerRef.current), []);
  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({
      show: true,
      type,
      message,
    });
    // Nowy toast unieważnia licznik poprzedniego (inaczej znikałby po ułamku sekundy).
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => ({ ...prev, show: false }));
    }, 4500);
  };

  // Zapis zmian w zakładce "Ogólne"
  const handleSaveGeneral = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (!firstName.trim()) {
      showToast('error', 'Niestety nie udało się zapisać zmian, spróbuj jeszcze raz');
      return;
    }

    if (!email.trim() || !email.includes('@')) {
      showToast('error', 'Niestety nie udało się zapisać zmian, spróbuj jeszcze raz');
      return;
    }

    setIsSaving(true);
    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();

    try {
      const result = await updateProfile({
        name: fullName,
        email: email.trim(),
        avatarUrl: avatarUrl,
      });

      if (result.success) {
        showToast('success', result.message || 'Zmiany zostały pomyślnie zapisane');
      } else {
        showToast('error', result.message || 'Niestety nie udało się zapisać zmian, spróbuj jeszcze raz');
      }
    } catch {
      showToast('error', 'Niestety nie udało się zapisać zmian, spróbuj jeszcze raz');
    } finally {
      setIsSaving(false);
    }
  };

  // Zapis hasła w zakładce "Bezpieczeństwo"
  const handleSavePassword = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (passwordMethod !== 'password' && passwordMethod !== 'emailCode') return;
    const usesEmailCode = passwordMethod === 'emailCode';
    if (usesEmailCode && !passwordCode.trim()) {
      showToast('error', 'Wpisz kod weryfikacyjny wysłany na adres e-mail konta.');
      return;
    }
    if (!usesEmailCode && !currentPassword) {
      showToast('error', 'Podaj obecne hasło, aby ustawić nowe.');
      return;
    }

    if (!password.trim() || password.length < 6) {
      showToast('error', 'Niestety nie udało się zapisać zmian, spróbuj jeszcze raz');
      return;
    }

    if (password !== confirmPassword) {
      showToast('error', 'Niestety nie udało się zapisać zmian, spróbuj jeszcze raz');
      return;
    }

    setIsSavingPassword(true);

    try {
      const result = await updateProfile(
        usesEmailCode
          ? { nonce: passwordCode.trim(), newPassword: password.trim() }
          : { currentPassword, newPassword: password.trim() }
      );

      if (result.success) {
        showToast('success', 'Zmiany zostały pomyślnie zapisane');
        setCurrentPassword('');
        setPasswordCode('');
        setIsCodeSent(false);
        setPassword('');
        setConfirmPassword('');
        setShowCurrentPassword(false);
        setShowPassword(false);
        setShowConfirmPassword(false);
      } else {
        showToast('error', result.message || 'Niestety nie udało się zapisać zmian, spróbuj jeszcze raz');
      }
    } catch {
      showToast('error', 'Niestety nie udało się zapisać zmian, spróbuj jeszcze raz');
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleSendPasswordCode = async () => {
    setIsSendingCode(true);
    try {
      await sendPasswordCodeApi();
      setIsCodeSent(true);
      showToast('success', 'Wysłaliśmy kod weryfikacyjny na adres e-mail konta.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Nie udało się wysłać kodu weryfikacyjnego.');
    } finally {
      setIsSendingCode(false);
    }
  };

  // Zapis w zakładce "Zaawansowane"
  const handleSaveAdvanced = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSavingAdvanced(true);

    try {
      localStorage.setItem('techni_pref_locker', defaultLocker.trim().toUpperCase());
      localStorage.setItem('techni_pref_phone', phone.trim());
      showToast('success', 'Zmiany zostały pomyślnie zapisane');
    } catch {
      showToast('error', 'Niestety nie udało się zapisać zmian, spróbuj jeszcze raz');
    } finally {
      setIsSavingAdvanced(false);
    }
  };

  const filteredAvatars = DEFAULT_AVATARS.filter((av) => {
    if (avatarFilter === 'all') return true;
    return av.gender === avatarFilter;
  });

  if (!isAuthenticated || !user) {
    return null;
  }

  return (
    <div className="w-full h-screen flex flex-col md:flex-row overflow-hidden bg-white text-slate-900">
      {/* 🚀 TOP ANIMATED TOAST NOTIFICATION */}
      <div
        role="status"
        aria-live="polite"
        aria-hidden={!toast.show}
        className={`fixed top-6 left-1/2 -translate-x-1/2 z-[100] transition-all duration-500 ease-out transform ${
          toast.show
            ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
            : 'opacity-0 -translate-y-8 scale-95 pointer-events-none'
        }`}
      >
        <div
          className={`flex items-center space-x-3 px-6 py-4 rounded-2xl shadow-2xl border backdrop-blur-xl ${
            toast.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-500/30 text-white shadow-emerald-900/30 ring-1 ring-emerald-400/20'
              : 'bg-rose-950/90 border-rose-500/30 text-white shadow-rose-900/30 ring-1 ring-rose-400/20'
          }`}
        >
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              toast.type === 'success' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 animate-in zoom-in-75 duration-200" />
            ) : (
              <AlertCircle className="w-5 h-5 animate-in zoom-in-75 duration-200" />
            )}
          </div>
          <div className="pr-3 text-left">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              {toast.type === 'success' ? 'Sukces' : 'Komunikat'}
            </p>
            <p className="text-sm font-semibold tracking-tight">{toast.message}</p>
          </div>
          <button
            onClick={() => setToast((prev) => ({ ...prev, show: false }))}
            aria-label="Zamknij komunikat"
            tabIndex={toast.show ? 0 : -1}
            className="p-1 hover:bg-white/10 rounded-lg transition-colors text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* =========================================
          LEWY PANEL BOCZNY (PEŁNA WYSOKOŚĆ EKRANU)
          ========================================= */}
      <aside className="w-full md:w-72 lg:w-80 h-auto md:h-full bg-[#FAF8F5] border-b md:border-b-0 md:border-r border-[#E7E2D8] flex flex-col justify-between p-6 shrink-0 overflow-y-auto">
        <div>
          {/* Powrót do sklepu */}
          <Link
            to="/"
            className="inline-flex items-center space-x-2 text-xs font-bold text-slate-500 hover:text-purple-600 transition-colors mb-6 group"
          >
            <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
            <span>Wróć do sklepu</span>
          </Link>

          {/* Logo TechniShop */}
          <div className="mb-8">
            <Logo size="sm" showSubtitle />
          </div>

          {/* Zakładki nawigacji */}
          <nav className="space-y-1.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 px-3 pb-2">
              Menu Ustawień
            </p>

            <Link to="/orders" className="w-full flex items-center space-x-3 px-4 py-3 rounded-2xl text-sm font-bold text-slate-600 hover:text-purple-600 hover:bg-white/80"><Package className="w-5 h-5"/><span>Moje zamówienia</span></Link>

            <button
              onClick={() => setActiveTab('general')}
              className={`w-full flex items-center space-x-3 px-4 py-3 rounded-2xl text-sm font-bold transition-all text-left ${
                activeTab === 'general'
                  ? 'bg-purple-600 text-white shadow-lg shadow-purple-600/25 scale-[1.01]'
                  : 'text-slate-600 hover:text-purple-600 hover:bg-white/80'
              }`}
            >
              <User className={`w-5 h-5 ${activeTab === 'general' ? 'text-white' : 'text-slate-400'}`} />
              <span>Ogólne</span>
            </button>

            <button
              onClick={() => setActiveTab('security')}
              className={`w-full flex items-center space-x-3 px-4 py-3 rounded-2xl text-sm font-bold transition-all text-left ${
                activeTab === 'security'
                  ? 'bg-purple-600 text-white shadow-lg shadow-purple-600/25 scale-[1.01]'
                  : 'text-slate-600 hover:text-purple-600 hover:bg-white/80'
              }`}
            >
              <Shield className={`w-5 h-5 ${activeTab === 'security' ? 'text-white' : 'text-slate-400'}`} />
              <span>Bezpieczeństwo</span>
            </button>

            <button
              onClick={() => setActiveTab('advanced')}
              className={`w-full flex items-center space-x-3 px-4 py-3 rounded-2xl text-sm font-bold transition-all text-left ${
                activeTab === 'advanced'
                  ? 'bg-purple-600 text-white shadow-lg shadow-purple-600/25 scale-[1.01]'
                  : 'text-slate-600 hover:text-purple-600 hover:bg-white/80'
              }`}
            >
              <Sliders className={`w-5 h-5 ${activeTab === 'advanced' ? 'text-white' : 'text-slate-400'}`} />
              <span>Zaawansowane</span>
            </button>
          </nav>
        </div>

        {/* Dolna sekcja profilu i wylogowania */}
        <div className="pt-6 mt-6 border-t border-[#E7E2D8] space-y-3">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-full overflow-hidden bg-purple-100 ring-2 ring-purple-200 shrink-0">
              <img src={avatarUrl} alt={user.name} className="w-full h-full object-cover" />
            </div>
            <div className="overflow-hidden text-left flex-1">
              <p className="text-xs font-bold text-slate-800 truncate">{user.name}</p>
              <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
            </div>
          </div>

          <button
            onClick={() => {
              logout();
              navigate('/');
            }}
            className="w-full flex items-center space-x-2 px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50 rounded-xl transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Wyloguj się</span>
          </button>
        </div>
      </aside>

      {/* =========================================
          PRAWY OBSZAR GŁÓWNY (PEŁNY EKRAN)
          ========================================= */}
      <main className="flex-1 h-full overflow-y-auto p-6 sm:p-10 lg:p-14 bg-white flex flex-col items-center">
        <div className="max-w-2xl w-full my-auto py-8">

          {/* =========================================
              ZAKŁADKA 1: OGÓLNE
              ========================================= */}
          {activeTab === 'general' && (
            <div className="space-y-8 animate-in fade-in duration-300">
              {/* Klikalny Avatar z wysuwanym okienkiem (dokładnie jak na rysunku) */}
              <div className="flex justify-center mb-4">
                <div className="relative" ref={avatarPickerRef}>
                  <button
                    type="button"
                    onClick={() => setIsAvatarModalOpen(!isAvatarModalOpen)}
                    className="relative group cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 rounded-full block"
                    title="Kliknij, aby wybrać avatar"
                    aria-label="Zmień avatar"
                    aria-expanded={isAvatarModalOpen}
                  >
                    <div className={`w-28 h-28 rounded-full overflow-hidden ring-4 transition-all bg-white shadow-lg ${
                      isAvatarModalOpen ? 'ring-purple-600 scale-105' : 'ring-purple-100 group-hover:ring-purple-500'
                    }`}>
                      <img
                        src={avatarUrl}
                        alt="Twój avatar"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <div className="absolute inset-0 rounded-full bg-slate-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white">
                      <Camera className="w-6 h-6 mb-0.5 drop-shadow" />
                      <span className="text-[9px] font-bold uppercase tracking-wider">Zmień</span>
                    </div>
                  </button>

                  {/* Wysuwane okienko z 10 avatarami (dużo szersze, swobodne, bez nachodzenia na siebie) */}
                  {isAvatarModalOpen && (
                    <div className="absolute top-full left-1/2 -translate-x-1/2 mt-3 w-[min(350px,calc(100vw-2rem))] md:top-1/2 md:left-full md:translate-x-0 md:-translate-y-1/2 md:mt-0 md:ml-5 md:w-[350px] z-50 bg-white border border-[#E7E2D8] rounded-3xl shadow-2xl p-4 animate-in fade-in slide-in-from-left-4 duration-200">
                      {/* Trójkącik wskazujący na avatar */}
                      <div className="hidden md:block absolute -left-2 top-1/2 -translate-y-1/2 w-4 h-4 bg-white border-l border-b border-[#E7E2D8] transform rotate-45 z-0" />

                      {/* Siatka 10 avatarów: 5 u góry, 5 na dole, bez żadnego tekstu */}
                      <div className="grid grid-cols-5 gap-3 relative z-10 place-items-center">
                        {DEFAULT_AVATARS.map((av) => {
                          const isSelected = avatarUrl === av.url;
                          return (
                            <button
                              key={av.id}
                              type="button"
                              onClick={() => {
                                setAvatarUrl(av.url);
                                setIsAvatarModalOpen(false);
                              }}
                              aria-label={`Wybierz avatar: ${av.name}`}
                              aria-pressed={isSelected}
                              className={`shrink-0 w-12 h-12 rounded-full overflow-hidden transition-all transform hover:scale-115 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 bg-white ${
                                isSelected
                                  ? 'ring-3 ring-purple-600 shadow-md scale-105'
                                  : 'ring-2 ring-slate-100 hover:ring-purple-400 shadow-sm'
                              }`}
                            >
                              <img
                                src={av.url}
                                alt={av.name}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Formularz z polami */}
              <form onSubmit={handleSaveGeneral} className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  {/* Pole: Imię */}
                  <div className="space-y-1.5">
                    <label htmlFor="settings-first-name" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      Imię
                    </label>
                    <input
                      id="settings-first-name"
                      autoComplete="given-name"
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Wpisz imię..."
                      required
                      className="w-full px-4 py-3 rounded-xl border border-[#D5CEC2] bg-white text-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-purple-600 focus:border-transparent transition-all placeholder:text-slate-400"
                    />
                  </div>

                  {/* Pole: Nazwisko */}
                  <div className="space-y-1.5">
                    <label htmlFor="settings-last-name" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      Nazwisko
                    </label>
                    <input
                      id="settings-last-name"
                      autoComplete="family-name"
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Wpisz nazwisko..."
                      className="w-full px-4 py-3 rounded-xl border border-[#D5CEC2] bg-white text-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-purple-600 focus:border-transparent transition-all placeholder:text-slate-400"
                    />
                  </div>
                </div>

                {/* Pole: Email */}
                <div className="space-y-1.5">
                  <label htmlFor="settings-email" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Adres email
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      id="settings-email"
                      autoComplete="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="twoj.email@example.com"
                      required
                      className="w-full pl-10 pr-4 py-3 rounded-xl border border-[#D5CEC2] bg-white text-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-purple-600 focus:border-transparent transition-all placeholder:text-slate-400"
                    />
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Na ten adres przesyłane są potwierdzenia zamówień oraz powiadomienia o logowaniu.
                  </p>
                </div>

                {/* Przycisk Zapisz po prawej na dole */}
                <div className="pt-6 border-t border-[#E7E2D8] flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="inline-flex items-center space-x-2 px-8 py-3 rounded-2xl bg-purple-600 hover:bg-purple-700 active:scale-95 text-white text-sm font-extrabold shadow-lg shadow-purple-600/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSaving ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Zapisywanie...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        <span>Zapisz</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* =========================================
              ZAKŁADKA 2: BEZPIECZEŃSTWO
              ========================================= */}
          {activeTab === 'security' && (
            <div className="space-y-8 animate-in fade-in duration-300">
              <form onSubmit={handleSavePassword} className="space-y-6">
                {passwordMethod === 'checking' && (
                  <p role="status" className="text-sm text-slate-500">Sprawdzanie sposobu logowania…</p>
                )}
                {passwordMethod === 'unknown' && (
                  <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                    Nie udało się sprawdzić, czy konto ma hasło.{' '}
                    <button type="button" className="font-bold underline" onClick={() => setPasswordMethodAttempt((n) => n + 1)}>
                      Spróbuj ponownie
                    </button>
                  </div>
                )}
                {/* Pole: Obecne hasło albo kod z e-maila (konta bez hasła) */}
                {passwordMethod === 'emailCode' ? (
                  <div className="space-y-3 rounded-2xl border border-purple-200 bg-purple-50/60 p-4">
                    <p className="text-sm text-slate-700">
                      Logujesz się przez Google, więc to konto nie ma jeszcze hasła. Aby ustawić hasło, wyślij kod
                      weryfikacyjny na adres e-mail konta i wpisz go poniżej.
                    </p>
                    <button
                      type="button"
                      onClick={handleSendPasswordCode}
                      disabled={isSendingCode}
                      className="inline-flex items-center gap-2 rounded-xl border border-purple-300 bg-white px-4 py-2 text-sm font-bold text-purple-700 hover:bg-purple-50 disabled:opacity-50"
                    >
                      <Mail className="w-4 h-4" />
                      <span>{isSendingCode ? 'Wysyłanie...' : isCodeSent ? 'Wyślij kod ponownie' : 'Wyślij kod'}</span>
                    </button>
                    <div className="space-y-1.5">
                      <label htmlFor="settings-password-code" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                        Kod z e-maila
                      </label>
                      <input
                        id="settings-password-code"
                        autoComplete="one-time-code"
                        inputMode="numeric"
                        value={passwordCode}
                        onChange={(e) => setPasswordCode(e.target.value)}
                        placeholder="Wpisz kod..."
                        required
                        className="w-full px-4 py-3 rounded-xl border border-[#D5CEC2] bg-white text-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-purple-600 focus:border-transparent transition-all placeholder:text-slate-400"
                      />
                    </div>
                  </div>
                ) : (
                <div className="space-y-1.5">
                  <label htmlFor="settings-current-password" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Obecne hasło
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      id="settings-current-password"
                      autoComplete="current-password"
                      type={showCurrentPassword ? 'text' : 'password'}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Wpisz obecne hasło..."
                      required
                      className="w-full pl-10 pr-12 py-3 rounded-xl border border-[#D5CEC2] bg-white text-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-purple-600 focus:border-transparent transition-all placeholder:text-slate-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-purple-600 transition-colors focus:outline-none"
                      title={showCurrentPassword ? 'Ukryj hasło' : 'Podejrzyj hasło'}
                    >
                      {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                )}

                {/* Pole: Nowe hasło */}
                <div className="space-y-1.5">
                  <label htmlFor="settings-password" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Nowe hasło
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      id="settings-password"
                      autoComplete="new-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Wpisz nowe hasło..."
                      required
                      className="w-full pl-10 pr-12 py-3 rounded-xl border border-[#D5CEC2] bg-white text-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-purple-600 focus:border-transparent transition-all placeholder:text-slate-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-purple-600 transition-colors focus:outline-none"
                      title={showPassword ? 'Ukryj hasło' : 'Podejrzyj hasło'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Hasło powinno mieć co najmniej 6 znaków.
                  </p>
                </div>

                {/* Pole: Powtórz hasło (niżej) */}
                <div className="space-y-1.5">
                  <label htmlFor="settings-password-confirm" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Powtórz hasło
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      id="settings-password-confirm"
                      autoComplete="new-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Powtórz nowe hasło..."
                      required
                      className="w-full pl-10 pr-12 py-3 rounded-xl border border-[#D5CEC2] bg-white text-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-purple-600 focus:border-transparent transition-all placeholder:text-slate-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-purple-600 transition-colors focus:outline-none"
                      title={showConfirmPassword ? 'Ukryj hasło' : 'Podejrzyj hasło'}
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Przycisk Zapisz po prawej na dole */}
                <div className="pt-6 border-t border-[#E7E2D8] flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={isSavingPassword || (passwordMethod !== 'password' && passwordMethod !== 'emailCode')}
                    className="inline-flex items-center space-x-2 px-8 py-3 rounded-2xl bg-purple-600 hover:bg-purple-700 active:scale-95 text-white text-sm font-extrabold shadow-lg shadow-purple-600/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSavingPassword ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Zapisywanie...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        <span>Zapisz</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* =========================================
              ZAKŁADKA 3: ZAAWANSOWANE
              ========================================= */}
          {activeTab === 'advanced' && (
            <div className="space-y-8 animate-in fade-in duration-300">
              <form onSubmit={handleSaveAdvanced} className="space-y-8">
                {/* SEKCJA 1: DANE DOSTAWY */}
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    {/* Ulubiony Paczkomat */}
                    <div className="space-y-1.5">
                      <label htmlFor="settings-locker" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                        Ulubiony Paczkomat InPost
                      </label>
                      <input
                        id="settings-locker"
                        type="text"
                        value={defaultLocker}
                        onChange={(e) => setDefaultLocker(e.target.value)}
                        placeholder="np. LBN01M lub KRA02N"
                        className="w-full px-4 py-3 rounded-xl border border-[#D5CEC2] bg-white text-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-purple-600 focus:border-transparent transition-all uppercase placeholder:normal-case placeholder:text-slate-400"
                      />
                    </div>

                    {/* Telefon */}
                    <div className="space-y-1.5">
                      <label htmlFor="settings-phone" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                        Numer telefonu do przesyłek
                      </label>
                      <input
                        id="settings-phone"
                        autoComplete="tel"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+48 123 456 789"
                        className="w-full px-4 py-3 rounded-xl border border-[#D5CEC2] bg-white text-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-purple-600 focus:border-transparent transition-all placeholder:text-slate-400"
                      />
                    </div>
                  </div>
                </div>

                {/* SEKCJA 2: POWIADOMIENIA E-MAIL */}
                <div className="pt-6 border-t border-[#E7E2D8] space-y-4">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Powiadomienia
                  </label>

                  <div className="space-y-3">
                    {/* Przełącznik 1 */}
                    <div
                      onClick={() => setNotifyOrders(!notifyOrders)}
                      className="flex items-center justify-between p-3.5 rounded-2xl hover:bg-slate-50 border border-transparent hover:border-[#E7E2D8] transition-all cursor-pointer select-none"
                    >
                      <div className="pr-4">
                        <p className="text-sm font-bold text-slate-800">Statusy paczek i kody odbioru</p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Powiadomienia o umieszczeniu przesyłki w Paczkomacie InPost
                        </p>
                      </div>

                      {/* Nowoczesny przełącznik iOS toggle */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={notifyOrders}
                        aria-label="Statusy paczek i kody odbioru"
                        className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors duration-200 shrink-0 ${
                          notifyOrders ? 'bg-purple-600' : 'bg-slate-200'
                        }`}
                      >
                        <div
                          className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-200 ${
                            notifyOrders ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {/* Przełącznik 2 */}
                    <div
                      onClick={() => setNotifyPromos(!notifyPromos)}
                      className="flex items-center justify-between p-3.5 rounded-2xl hover:bg-slate-50 border border-transparent hover:border-[#E7E2D8] transition-all cursor-pointer select-none"
                    >
                      <div className="pr-4">
                        <p className="text-sm font-bold text-slate-800">Dropy odzieży i kody rabatowe</p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Informacje o limitowanych kolekcjach i okazjonalnych zniżkach
                        </p>
                      </div>

                      {/* Nowoczesny przełącznik iOS toggle */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={notifyPromos}
                        aria-label="Dropy odzieży i kody rabatowe"
                        className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors duration-200 shrink-0 ${
                          notifyPromos ? 'bg-purple-600' : 'bg-slate-200'
                        }`}
                      >
                        <div
                          className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-200 ${
                            notifyPromos ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>

                {/* SEKCJA 3: STREFA KONTA */}
                <div className="pt-6 border-t border-[#E7E2D8] space-y-3">
                  <div className="flex items-center justify-between py-2">
                    <div>
                      <p className="text-sm font-bold text-slate-800">Usunięcie konta</p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Konto zostanie dezaktywowane, a historia zamówień zachowana.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isDeletingAccount}
                      onClick={async () => {
                        if (!window.confirm('Czy na pewno chcesz dezaktywować konto? Historia zamówień zostanie zachowana.')) return;
                        if (isDeletingAccount) return;
                        setIsDeletingAccount(true);
                        let result: DeactivationResult;
                        try {
                          result = await deactivateAccountApi();
                        } catch {
                          result = { status: 'not_started' };
                        }
                        setIsDeletingAccount(false);
                        if (result.status === 'not_started') {
                          showToast(
                            'error',
                            result.reason === 'restoration_in_progress'
                              ? 'Konto jest właśnie przywracane przez obsługę — dezaktywacja nie jest teraz możliwa.'
                              : 'Nie udało się dezaktywować konta. Konto pozostaje aktywne — spróbuj ponownie.'
                          );
                          return;
                        }
                        // completed lub pending: dane konta są już zablokowane, więc wylogowujemy.
                        logout();
                        navigate('/login', {
                          replace: true,
                          state: {
                            info:
                              result.status === 'completed'
                                ? 'Konto zostało dezaktywowane. Historia zamówień została zachowana.'
                                : 'Konto zostało dezaktywowane — jego dane są już zablokowane. Ostatni krok (blokada logowania) dokończy się przy kolejnej próbie logowania albo zrobi to obsługa sklepu.',
                          },
                        });
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-red-600 border border-red-200 hover:bg-red-50 hover:border-red-300 transition-colors shrink-0"
                    >
                      {isDeletingAccount ? 'Zapisywanie…' : 'Dezaktywuj konto'}
                    </button>
                  </div>
                </div>

                {/* PRZYCISK ZAPISZ PO PRAWEJ NA DOLE */}
                <div className="pt-6 border-t border-[#E7E2D8] flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={isSavingAdvanced}
                    className="inline-flex items-center space-x-2 px-8 py-3 rounded-2xl bg-purple-600 hover:bg-purple-700 active:scale-95 text-white text-sm font-extrabold shadow-lg shadow-purple-600/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSavingAdvanced ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Zapisywanie...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        <span>Zapisz</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </main>

    </div>
  );
};
