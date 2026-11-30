<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Ingredient extends Model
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
            'cost_per_portion' => 'integer',
            'standard_portion' => 'integer',
            'unlock_level' => 'integer',
            'unlock_chapter' => 'integer',
            'buddy_coin_cost' => 'integer',
            'buddy_gem_cost' => 'integer',
            'sort_order' => 'integer',
        ];
    }
}
