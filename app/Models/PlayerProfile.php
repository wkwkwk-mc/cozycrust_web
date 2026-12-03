<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class PlayerProfile extends Model
{
    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'active_slot_number' => 'integer',
            'settings_json' => 'array',
            'last_seen_at' => 'datetime',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function defaultSettings(): array
    {
        return [
            'bgmVolume' => 0.46,
            'sfxVolume' => 1.0,
            'ambientVolume' => 0.45,
            'bgmMuted' => false,
            'sfxMuted' => false,
            'textSpeed' => 1.0,
            'hapticsEnabled' => true,
            'screenShakeEnabled' => true,
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    /**
     * @return HasMany<SaveSlot, $this>
     */
    public function saveSlots(): HasMany
    {
        return $this->hasMany(SaveSlot::class, 'player_profile_id')->orderBy('slot_number');
    }
}
