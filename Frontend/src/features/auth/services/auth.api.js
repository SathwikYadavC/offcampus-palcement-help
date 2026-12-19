import axios from 'axios'


const api = axios.create({
    baseURL: 'http://localhost:3000',
    withCredentials: true
})

export async function register({username, email, password}) {

    try{
        const response = await api.post('/api/auth/register', {
            username, email, password
        })

        return response.data
    } catch (err){

        console.error(err)

    }
}

export async function login({email, password}) {
    const response = await api.post('/api/auth/login', {
        email, password
    })
    return response.data
}

export async function logout() {

    try{
        const response = await api.get('/api/auth/logout')
    } catch (err){

        console.error(err)

    }
}

export async function getCurrentUser() {
    const response = await api.get('/api/auth/get-user')
    return response.data
}