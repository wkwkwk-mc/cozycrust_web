<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Recipe extends Model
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
            'has_cheese' => 'boolean',
            'toppings_json' => 'array',
            'default_slices' => 'integer',
            'base_price' => 'integer',
            'unlock_level' => 'integer',
            'unlock_chapter' => 'integer',
            'sort_order' => 'integer',
        ];
    }
}
