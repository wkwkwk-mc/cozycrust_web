<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DailyChallengeRun extends Model
{
    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'challenge_date' => 'date:Y-m-d',
            'score' => 'integer',
            'pizzas_served' => 'integer',
            'perfect_orders' => 'integer',
            'coins_earned' => 'integer',
            'zero_waste' => 'boolean',
            'elapsed_seconds' => 'integer',
            'reward_claimed' => 'boolean',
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
     * @return BelongsTo<SaveSlot, $this>
     */
    public function saveSlot(): BelongsTo
    {
        return $this->belongsTo(SaveSlot::class, 'save_slot_id');
    }
}
