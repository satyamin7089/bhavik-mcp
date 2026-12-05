<?php
/**
 * Plugin Name: Knowledge Hub MCP REST Bridge
 * Description: Permission-checked REST access to the theme's Knowledge Hub SEO and summary source fields.
 * Version: 1.0.0
 * Requires at least: 5.6
 * Requires PHP: 7.4
 */
if ( ! defined( 'ABSPATH' ) ) { exit; }

add_action( 'rest_api_init', function () {
    register_rest_route( 'knowledge-hub-mcp/v1', '/articles/(?P<id>\d+)/fields', array(
        array(
            'methods' => WP_REST_Server::READABLE,
            'permission_callback' => 'khmcp_permission',
            'callback' => 'khmcp_read_fields',
        ),
        array(
            'methods' => WP_REST_Server::EDITABLE,
            'permission_callback' => 'khmcp_permission',
            'callback' => 'khmcp_update_fields',
            'args' => array(
                'ab_meta_title' => array( 'type' => 'string', 'maxLength' => 255, 'sanitize_callback' => 'sanitize_text_field' ),
                'ab_meta_description' => array( 'type' => 'string', 'maxLength' => 320, 'sanitize_callback' => 'sanitize_textarea_field' ),
            ),
        ),
    ) );
} );

function khmcp_permission( $request ) {
    $post = get_post( (int) $request['id'] );
    if ( ! $post || 'knowledge' !== $post->post_type ) {
        return new WP_Error( 'khmcp_not_found', 'Knowledge article not found.', array( 'status' => 404 ) );
    }
    if ( ! current_user_can( 'edit_post', $post->ID ) ) {
        return new WP_Error( 'khmcp_forbidden', 'You cannot edit this article.', array( 'status' => rest_authorization_required_code() ) );
    }
    return true;
}
function khmcp_read_fields( $request ) {
    $id = (int) $request['id'];
    $result = array();
    foreach ( array( 'ab_meta_title', 'ab_meta_description', 'abk_direct_answer', 'abk_why', 'abk_comparison_rows', 'abk_when_rows', 'abk_faqs', 'abk_related_links' ) as $key ) {
        $result[ $key ] = get_post_meta( $id, $key, true );
    }
    return rest_ensure_response( $result );
}
function khmcp_update_fields( $request ) {
    $id = (int) $request['id'];
    $changed = false;
    foreach ( array( 'ab_meta_title', 'ab_meta_description' ) as $key ) {
        if ( $request->has_param( $key ) ) {
            update_post_meta( $id, $key, $request->get_param( $key ) );
            $changed = true;
        }
    }
    if ( ! $changed ) { return new WP_Error( 'khmcp_missing_fields', 'Provide an SEO field.', array( 'status' => 400 ) ); }
    return khmcp_read_fields( $request );
}
