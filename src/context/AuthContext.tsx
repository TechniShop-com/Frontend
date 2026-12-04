import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { User } from '../types';
import {
  loginUserApi,
  registerUserApi,
  updateUserProfileApi,
  googleAuthApi,
  profileFromRow,
  getMyAccountStateApi,
  closeUnusableSession,
} from '../services/api';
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
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Wyciąga komunikat z błędu Supabase / Error
const errorMessage = (err: unknown): string | undefined =>
  err instanceof Error
    ? err.message
    : typeof err === 'object' && err && 'message' in err
      ? String((err as { message: unknown }).message)
      : undefined;

const sameUser = (a: User | null, b: User | null) =>
  a === b ||
  (!!a && !!b && a.id === b.id && a.name === b.name && a.email === b.email && a.avatarUrl === b.avatarUrl && a.role === b.role);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUserState] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const userRef = useRef<User | null>(null);

  // Każdy zapis użytkownika (logowanie, wylogowanie, zapis profilu, zdarzenie Supabase)
  // dostaje nową wersję; odpowiedź `loadProfile` rozpoczęta przed nim jest odrzucana.
  // Dzięki temu np. wolne wczytanie profilu nie „zaloguje” ponownie kogoś, kto właśnie
  // się wylogował, ani nie przywróci starego imienia po zapisaniu ustawień.
  const versionRef = useRef(0);
  const commitUser = useCallback((next: User | null) => {
    versionRef.current += 1;
    // Ten sam profil = ten sam obiekt, więc formularze zależne od `user` nie są resetowane
    // przy każdym zdarzeniu Supabase (np. SIGNED_IN po powrocie do karty).
    const value = sameUser(userRef.current, next) ? userRef.current : next;
    userRef.current = value;
    setUserState(value);
    // Rozstrzygnięty stan użytkownika kończy początkowe ładowanie — także wtedy, gdy
    // wczytanie sesji zostało wyprzedzone przez logowanie i jego wynik odrzucono.
    setIsAuthLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    const loadProfile = async (authUser: { id: string; email?: string } | null) => {
      const version = ++versionRef.current;
      const isCurrent = () => active && version === versionRef.current;
      if (!authUser) {
        commitUser(null);
        setIsAuthLoading(false);
        return;
      }
      try {
        const { data, error } = await supabase.from('profiles').select('*').eq('id', authUser.id).maybeSingle();
        if (!isCurrent()) return;
        if (error) {
          // Błąd przejściowy (np. sieć przy odświeżeniu sesji) nie wylogowuje tego samego użytkownika.
          if (userRef.current?.id !== authUser.id) commitUser(null);
          return;
        }
        if (!data || data.is_deleted) {
          commitUser(null);
          // Sesja bez dostępnego profilu: konto dezaktywowane / przywracane albo sesja
          // sprzed przywrócenia. Zamykamy ją, zamiast zostawiać „zalogowanego” w Auth.
          // Stan 'none' to np. świeża rejestracja, której profil jeszcze się zapisuje.
          const state = await getMyAccountStateApi();
          if (isCurrent() && state && state !== 'none') await closeUnusableSession(state);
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
          if (!isCurrent()) return;
          if (!syncError && updated) row = updated;
          else row = { ...data, email: authUser.email };
        }
        commitUser(profileFromRow(row));
      } catch {
        if (isCurrent() && userRef.current?.id !== authUser.id) commitUser(null);
      } finally {
        if (isCurrent()) setIsAuthLoading(false);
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
  }, [commitUser]);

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
        commitUser(result.user);
        return { success: true };
      }
      return { success: false, message: 'Nieprawidłowe dane logowania' };
    } catch (err: unknown) {
      return { success: false, message: errorMessage(err) || 'Nieprawidłowy adres email lub hasło.' };
    }
  }, [commitUser]);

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
        commitUser(result.user);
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
  }, [commitUser]);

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
        commitUser(result.user);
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
  }, [user, commitUser]);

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
    commitUser(null);
    void supabase.auth.signOut();
  }, [commitUser]);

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
    }),
    [user, isAuthLoading, login, register, loginWithGoogle, updateProfile, logout]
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
