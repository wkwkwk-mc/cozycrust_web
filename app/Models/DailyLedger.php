<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DailyLedger extends Model
{
    public const UPDATED_AT = null;

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'day' => 'integer',
            'orders_served' => 'integer',
            'perfect_orders' => 'integer',
            'sales_coins' => 'integer',
            'tip_coins' => 'integer',
            'ingredient_cost' => 'integer',
            'rent_cost' => 'integer',
            'xp_gained' => 'integer',
            'tossed_pizzas' => 'integer',
            'reviews_json' => 'array',
        ];
    }
}
