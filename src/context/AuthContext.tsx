import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { User } from '../types';
import { loginUserApi, registerUserApi, updateUserProfileApi, googleAuthApi, profileFromRow } from '../services/api';
import { supabase } from '../lib/supabase';

type AuthResult = { success: boolean; message?: string };
type RegisterResult = AuthResult & { requiresEmailConfirmation?: boolean };

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isAuthLoading: boolean;
  login: (email: string, password: string) => Promise<AuthResult>;
  register: (name: string, email: string, password: string) => Promise<RegisterResult>;
  loginWithGoogle: () => Promise<AuthResult>;
  updateProfile: (data: {
    name?: string;
    email?: string;
    avatarUrl?: string;
    password?: string;
    currentPassword?: string;
    newPassword?: string;
    nonce?: string;
  }) => Promise<AuthResult>;
  logout: () => void;
  isAuthModalOpen: boolean;
  authMode: 'login' | 'register';
  openAuthModal: (mode?: 'login' | 'register') => void;
  closeAuthModal: () => void;
  setAuthMode: (mode: 'login' | 'register') => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Wyciąga komunikat z błędu Supabase / Error
const errorMessage = (err: unknown): string | undefined =>
  err instanceof Error
    ? err.message
    : typeof err === 'object' && err && 'message' in err
      ? String((err as { message: unknown }).message)
      : undefined;

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let requestVersion = 0;
    const loadProfile = async (authUser: { id: string; email?: string } | null) => {
      const version = ++requestVersion;
      if (!authUser) {
        setUser(null);
        setIsAuthLoading(false);
        return;
      }
      try {
        const { data, error } = await supabase.from('profiles').select('*').eq('id', authUser.id).maybeSingle();
        if (!active || version !== requestVersion) return;
        if (error || !data || data.is_deleted) {
          setUser(null);
          return;
        }
        let row = data;
        // Synchronizacja adresu email po potwierdzeniu zmiany w Supabase Auth
        if (authUser.email && data.email !== authUser.email) {
          const { data: updated, error: syncError } = await supabase
            .from('profiles')
            .update({ email: authUser.email })
            .eq('id', authUser.id)
            .select()
            .maybeSingle();
          if (!active || version !== requestVersion) return;
          if (!syncError && updated) row = updated;
          else row = { ...data, email: authUser.email };
        }
        setUser(profileFromRow(row));
      } catch {
        if (active && version === requestVersion) setUser(null);
      } finally {
        if (active && version === requestVersion) setIsAuthLoading(false);
      }
    };

    supabase.auth.getSession().then(({ data }) => loadProfile(data.session?.user || null));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      void loadProfile(session?.user || null);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  // Usunięcie nieużywanych, starych danych profilu z localStorage
  useEffect(() => {
    try {
      localStorage.removeItem('techni_user');
      // Dawna lista kodów rabatowych trzymana tylko w przeglądarce (kody są teraz w bazie).
      localStorage.removeItem('technishop_coupons');
    } catch {}
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (!email || !password) {
      return { success: false, message: 'Wypełnij wszystkie pola' };
    }

    try {
      const result = await loginUserApi(email, password);
      if (result && result.user) {
        setUser(result.user);
        setIsAuthModalOpen(false);
        return { success: true };
      }
      return { success: false, message: 'Nieprawidłowe dane logowania' };
    } catch (err: unknown) {
      return { success: false, message: errorMessage(err) || 'Nieprawidłowy adres email lub hasło.' };
    }
  }, []);

  const register = useCallback(async (name: string, email: string, password: string): Promise<RegisterResult> => {
    if (!name || !email || !password) {
      return { success: false, message: 'Wypełnij wszystkie wymagane pola' };
    }
    if (password.length < 6) {
      return { success: false, message: 'Hasło musi mieć co najmniej 6 znaków' };
    }

    try {
      const result = await registerUserApi(name, email, password);
      if ('requiresEmailConfirmation' in result && result.requiresEmailConfirmation) {
        return { success: true, message: result.message, requiresEmailConfirmation: true };
      }
      if (result && result.user) {
        setUser(result.user);
        setIsAuthModalOpen(false);
        return { success: true };
      }
      return { success: false, message: 'Nie udało się zarejestrować konta' };
    } catch (err: unknown) {
      console.error('Błąd rejestracji w API:', err);
      return {
        success: false,
        message: errorMessage(err) || 'Nie udało się utworzyć konta.',
      };
    }
  }, []);

  const updateProfile = useCallback(async (data: {
    name?: string;
    email?: string;
    avatarUrl?: string;
    password?: string;
    currentPassword?: string;
    newPassword?: string;
    nonce?: string;
  }): Promise<AuthResult> => {
    if (!user) {
      return { success: false, message: 'Nie jesteś zalogowany' };
    }

    try {
      const result = await updateUserProfileApi(user.id, data);
      if (result && result.user) {
        setUser(result.user);
        return { success: true, message: result.message || 'Profil został pomyślnie zaktualizowany' };
      }
      return { success: false, message: 'Nie udało się zaktualizować profilu' };
    } catch (err: unknown) {
      console.error('Błąd aktualizacji profilu w API:', err);
      return {
        success: false,
        message: errorMessage(err) || 'Niestety nie udało się zapisać zmian, spróbuj jeszcze raz',
      };
    }
  }, [user]);

  const loginWithGoogle = useCallback(async (): Promise<AuthResult> => {
    try {
      await googleAuthApi();
      return { success: true, message: 'Przekierowanie do Google' };
    } catch (err: unknown) {
      console.error('Błąd logowania przez Google w API:', err);
      return {
        success: false,
        message: errorMessage(err) || 'Błąd połączenia z serwerem podczas logowania przez Google.',
      };
    }
  }, []);

  const logout = useCallback(() => {
    void supabase.auth.signOut();
    setUser(null);
  }, []);

  const openAuthModal = useCallback((mode: 'login' | 'register' = 'login') => {
    setAuthMode(mode);
    setIsAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setIsAuthModalOpen(false);
  }, []);

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      isAuthenticated: !!user,
      isAuthLoading,
      login,
      register,
      loginWithGoogle,
      updateProfile,
      logout,
      isAuthModalOpen,
      authMode,
      openAuthModal,
      closeAuthModal,
      setAuthMode,
    }),
    [user, isAuthLoading, login, register, loginWithGoogle, updateProfile, logout, isAuthModalOpen, authMode, openAuthModal, closeAuthModal]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
