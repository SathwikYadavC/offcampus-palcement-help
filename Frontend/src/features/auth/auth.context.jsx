import { createContext, useCallback, useEffect, useState } from 'react';
import { getCurrentUser, login, logout, register } from './services/auth.api';

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    const refresh = useCallback(async () => {
        setLoading(true);
        try {
            const data = await getCurrentUser();
            setUser(data?.user ?? null);
            return data?.user ?? null;
        } catch (error) {
            if (error?.response?.status !== 401) {
                console.error('Could not restore session:', error);
            }
            setUser(null);
            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        refresh();
    }, [refresh]);

    const handleLogin = useCallback(async (email, password) => {
        setLoading(true);
        try {
            const data = await login({ email, password });
            setUser(data.user);
            return data.user;
        } finally {
            setLoading(false);
        }
    }, []);

    const handleRegister = useCallback(async (username, email, password) => {
        setLoading(true);
        try {
            const data = await register({ username, email, password });
            setUser(data?.user ?? null);
            return data?.user ?? null;
        } finally {
            setLoading(false);
        }
    }, []);

    const handleLogout = useCallback(async () => {
        setLoading(true);
        try {
            await logout();
            setUser(null);
        } finally {
            setLoading(false);
        }
    }, []);

    const updateUserSkills = useCallback((skills) => {
        setUser((currentUser) => (currentUser ? { ...currentUser, skills } : currentUser));
    }, []);

    const value = {
        user,
        setUser,
        loading,
        isLoading: loading,
        isAuthenticated: Boolean(user),
        setLoading,
        login: handleLogin,
        logout: handleLogout,
        refresh,
        handleLogin,
        handleRegister,
        handleLogout,
        getCurrentUser,
        updateUserSkills
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};
