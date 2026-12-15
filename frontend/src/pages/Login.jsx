/**
 * Login page — hosts AuthForm.
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */
import AuthForm from '../components/AuthForm.jsx'

export default function Login() {
  return (
    <div className="container" style={{ display: 'grid', placeItems: 'center', padding: '64px 0 96px' }}>
      <AuthForm />
    </div>
  )
}
