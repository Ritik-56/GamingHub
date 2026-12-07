import { useState } from 'react';
import { createPortal } from 'react-dom';
import { customerApi } from '../services/api';
import GamerAvatar, { GAMER_AVATARS, DEFAULT_AVATAR_ID } from './GamerAvatar';

const SUGGESTED_GAMES = ['Valorant', 'FIFA / EA FC', 'CS2', 'GTA V', 'Fortnite', 'Call of Duty', 'Tekken 8', 'BGMI'];

export default function EditProfileModal({ user, onClose, onSaved }) {
  const [avatar, setAvatar] = useState(user?.avatar || DEFAULT_AVATAR_ID);
  const [username, setUsername] = useState(user?.username || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [games, setGames] = useState(Array.isArray(user?.favouriteGames) ? user.favouriteGames : []);
  const [gameInput, setGameInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const addGame = (raw) => {
    const val = String(raw || '').trim().slice(0, 40);
    if (!val) return;
    if (games.length >= 5) {
      setError('Maximum 5 favourite games allowed');
      return;
    }
    if (games.some((g) => g.toLowerCase() === val.toLowerCase())) {
      setGameInput('');
      return;
    }
    setGames([...games, val]);
    setGameInput('');
    if (error) setError('');
  };

  const removeGame = (index) => {
    setGames(games.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const trimmedUsername = username.trim();
    if (trimmedUsername && !/^[a-zA-Z0-9_]{3,20}$/.test(trimmedUsername)) {
      setError('Username must be 3–20 characters (letters, numbers, and underscores only)');
      return;
    }
    if (bio.trim().length > 150) {
      setError('Bio must be at most 150 characters');
      return;
    }

    setSaving(true);
    try {
      const res = await customerApi.put('/auth/profile', {
        avatar,
        username: trimmedUsername || null,
        bio: bio.trim(),
        favouriteGames: games,
      });
      onSaved(res.data.data.user);
    } catch (err) {
      setError(err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="modal-overlay" onClick={() => !saving && onClose()}>
      <div
        className="modal"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '560px', maxHeight: '90vh', overflowY: 'auto' }}
      >
        <div className="modal-header">
          <h3 className="modal-title">Edit Gamer Profile</h3>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          {/* Avatar Grid */}
          <div className="form-group">
            <label className="form-label">Select Gaming Avatar</label>
            <div className="gp-avatar-grid">
              {GAMER_AVATARS.map((av) => {
                const selected = avatar === av.id;
                return (
                  <button
                    key={av.id}
                    type="button"
                    className={`gp-avatar-option ${selected ? 'gp-avatar-option--active' : ''}`}
                    onClick={() => setAvatar(av.id)}
                    disabled={saving}
                    title={av.label}
                  >
                    <GamerAvatar avatarId={av.id} size={46} />
                    <span className="gp-avatar-label">{av.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Username */}
          <div className="form-group">
            <label className="form-label" htmlFor="gp-username">
              Gamer Username <span className="form-optional">(3–20 chars: A-Z, 0-9, _)</span>
            </label>
            <input
              id="gp-username"
              type="text"
              className="form-input"
              placeholder="e.g. CyberWolf_99"
              maxLength={20}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={saving}
            />
          </div>

          {/* Bio */}
          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="form-label" htmlFor="gp-bio">Bio</label>
              <span className="td-muted">{bio.length} / 150</span>
            </div>
            <textarea
              id="gp-bio"
              className="form-input"
              rows={2}
              maxLength={150}
              placeholder="Tell other players what you play..."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              disabled={saving}
            />
          </div>

          {/* Favourite Games */}
          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="form-label" htmlFor="gp-game-input">Favourite Games</label>
              <span className="td-muted">{games.length} / 5</span>
            </div>

            <div className="rw-coupon-input-row">
              <input
                id="gp-game-input"
                type="text"
                className="form-input"
                placeholder="Add a game (e.g. Valorant)"
                maxLength={40}
                value={gameInput}
                onChange={(e) => setGameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addGame(gameInput);
                  }
                }}
                disabled={saving || games.length >= 5}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => addGame(gameInput)}
                disabled={saving || games.length >= 5 || !gameInput.trim()}
              >
                Add
              </button>
            </div>

            {games.length > 0 && (
              <div className="gp-tags-row" style={{ marginTop: 'var(--space-2)' }}>
                {games.map((g, idx) => (
                  <span key={`${g}-${idx}`} className="gp-game-tag gp-game-tag--editable">
                    {g}
                    <button
                      type="button"
                      className="gp-tag-remove"
                      onClick={() => removeGame(idx)}
                      disabled={saving}
                      aria-label={`Remove ${g}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            {games.length < 5 && (
              <div className="gp-suggested-games">
                {SUGGESTED_GAMES.filter((sg) => !games.some((g) => g.toLowerCase() === sg.toLowerCase())).map((sg) => (
                  <button
                    key={sg}
                    type="button"
                    className="chip"
                    onClick={() => addGame(sg)}
                    disabled={saving}
                  >
                    + {sg}
                  </button>
                ))}
              </div>
            )}
          </div>

          {error && <div className="form-error">{error}</div>}

          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
