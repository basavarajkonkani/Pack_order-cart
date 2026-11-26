import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Paper,
  TextField,
  Button,
  Typography,
  Alert,
  CircularProgress,
  Link,
} from '@mui/material';
import { ArrowBack } from '@mui/icons-material';
import { sendPasswordResetEmail } from './passwordResetApi';

export default function ForgotPasswordEmailPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    setLoading(true);

    try {
      await sendPasswordResetEmail(email.trim());
      setSuccess(true);
      setEmail('');
      
      // After 3 seconds, redirect back to login
      setTimeout(() => {
        navigate('/login', { replace: true });
      }, 3000);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to send password reset email. Please try again.';
      setError(message);
      setLoading(false);
    }
  };

  if (success) {
    return (
      <Box
        sx={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          bgcolor: 'background.default',
          p: 2,
        }}
      >
        <Paper elevation={0} sx={{ p: 5, width: 420, border: '1px solid', borderColor: 'divider', textAlign: 'center' }}>
          <Alert severity="success" sx={{ mb: 2 }}>
            Password reset email sent!
          </Alert>
          <Typography variant="body1" sx={{ mb: 2 }}>
            If an account exists for this email address, you will receive a password reset link within a few minutes.
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Check your inbox and spam folder. The link is valid for 24 hours.
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Redirecting to login in a few seconds...
          </Typography>
        </Paper>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: 'background.default',
        p: 2,
      }}
    >
      <Paper elevation={0} sx={{ p: 5, width: 420, border: '1px solid', borderColor: 'divider' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3 }}>
          <Link
            component="button"
            type="button"
            underline="hover"
            onClick={() => navigate('/login')}
            disabled={loading}
            sx={{ display: 'flex', alignItems: 'center', gap: 0.5, fontSize: 14 }}
          >
            <ArrowBack fontSize="small" />
            Back to Login
          </Link>
        </Box>

        <Box sx={{ mb: 3 }}>
          <Typography variant="h5" sx={{ mb: 1 }}>
            Reset Password
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Enter your email address and we'll send you a link to reset your password.
          </Typography>
        </Box>

        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <TextField
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
            autoComplete="email"
            fullWidth
            disabled={loading}
          />
          <Button
            type="submit"
            variant="contained"
            size="large"
            disabled={loading || !email.trim()}
            sx={{ mt: 1, height: 46 }}
          >
            {loading ? <CircularProgress size={22} color="inherit" /> : 'Send Reset Link'}
          </Button>
        </Box>

        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 3, textAlign: 'center' }}>
          The reset link will be valid for 24 hours. If you don't receive it, check your spam folder.
        </Typography>
      </Paper>
    </Box>
  );
}
