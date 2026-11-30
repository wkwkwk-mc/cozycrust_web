<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Upgrade extends Model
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
            'max_tier' => 'integer',
            'tier_costs_json' => 'array',
            'tier_benefits_json' => 'array',
            'sort_order' => 'integer',
        ];
    }
}
