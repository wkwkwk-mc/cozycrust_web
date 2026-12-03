<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ExteriorSkin extends Model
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
            'price_coins' => 'integer',
            'price_gems' => 'integer',
            'required_chapter' => 'integer',
            'tip_bonus_pct' => 'float',
            'patience_bonus_pct' => 'float',
            'sort_order' => 'integer',
        ];
    }
}
