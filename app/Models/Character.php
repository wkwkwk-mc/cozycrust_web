<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Character extends Model
{
    public $incrementing = false;

    public $timestamps = false;

    protected $keyType = 'string';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'unlock_day' => 'integer',
            'tip_bonus_pct' => 'float',
            'patience_bonus_pct' => 'float',
            'xp_bonus_pct' => 'float',
            'signature_spec_json' => 'array',
        ];
    }

    /**
     * @return HasMany<OrderTemplate, $this>
     */
    public function orderTemplates(): HasMany
    {
        return $this->hasMany(OrderTemplate::class, 'character_id');
    }
}
