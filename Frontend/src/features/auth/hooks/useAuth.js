import {useContext, useEffect} from 'react';
import { AuthContext } from "../auth.context.jsx";
import { login, register, logout, getCurrentUser } from "../services/auth.api.js"; 

export const useAuth = () => {
    const context =  useContext(AuthContext);
    const {user, setUser, loading, setLoading} = context;

    const updateUserSkills = (skills) => {
        setUser((currentUser) => currentUser ? { ...currentUser, skills } : currentUser);
    }

    const handleLogin = async (email, password) => {
        setLoading(true);
        try {
            const data = await login({email, password});
            setUser(data.user);
        } finally {
            setLoading(false);
        }
    }

    const handleRegister = async (username, email, password) => {
        setLoading(true);
        const data = await register({username, email, password});
        setUser(data.user);
        setLoading(false);
    }

    const handleLogout = async () => {
        setLoading(true);
        await logout();
        setUser(null);
        setLoading(false);
    }

    useEffect(() => {

        const getAndSetUser = async () => {
            try {
                const data = await getCurrentUser();
                setUser(data.user);
            } catch (error) {
                if (error.response?.status !== 401) {
                    console.error('Could not restore session:', error);
                }
                setUser(null);
            } finally {
                setLoading(false);
            }
        }
        getAndSetUser();

    }, [])

    return { user, loading, handleLogin, handleRegister, handleLogout, getCurrentUser, updateUserSkills };
         
}